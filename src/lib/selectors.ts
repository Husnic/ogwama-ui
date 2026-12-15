/* Pure selectors: every dashboard figure is computed from the logged records. Cached per input identity. */
import { CATEGORIES } from "./catalog";
import { ts, type Range } from "./periods";
import type { Category, Settings } from "./types";
import type { World } from "./sim";

export type Data = Pick<World, "wards" | "lgas" | "psps" | "vehicles" | "allocations" | "requests" | "parents" | "premises" | "bills" | "payments" | "settlements" | "batches" | "recon" | "refunds" | "runs" | "disputes" | "complaints" | "sites" | "gateLogs" | "scavengers" | "cases" | "industries" | "vendors" | "manifests" | "centres" | "outreach" | "tariffs" | "splits" | "staff" | "accounts" | "notices"> & { settings: Settings; clock: string };
export type Scope = Set<string> | null; // ward ids, null = state-wide

const within = (s: string | undefined, r: Range) => !!s && ts(s) >= r.from.getTime() && ts(s) <= r.to.getTime();
const cache = new WeakMap<object, Map<string, unknown>>();
function memo<R>(key: object, sub: string, fn: () => R): R {
  let m = cache.get(key);
  if (!m) cache.set(key, (m = new Map()));
  if (m.has(sub)) return m.get(sub) as R;
  const v = fn();
  if (m.size > 60) m.clear();
  m.set(sub, v);
  return v;
}
const rk = (r: Range) => `${r.from.getTime()}-${r.to.getTime()}`;

/* ── Allocation helpers ── */
export function activeAllocations(d: Data, at = ts(d.clock)) {
  return memo(d.allocations, `act${Math.floor(at / 60000)}`, () => {
    const m = new Map<string, (typeof d.allocations)[number]>();
    for (const a of d.allocations) if (ts(a.from) <= at && (!a.to || ts(a.to) > at)) m.set(`${a.wardId}|${a.category}`, a);
    return m;
  });
}

export interface WardStat {
  wardId: string;
  live: boolean;
  premises: number;
  verified: number;
  unverified: number;
  dupes: number;
  est: number;
  enumeration: number;
  bills: number;
  paidBills: number;
  paidPct: number;
  billed: number;
  collected: number;
  arrears: number;
  arrearsCount: number;
  openComplaints: number;
  complaints: number;
  runs: number;
  onTime: number;
  missed: number;
  onTimePct: number;
  pickupT: number;
  cases: number;
  allocated: number;
  gaps: Category[];
}

/** Per-ward roll-up for a period (bills by issue date, payments by payment date, runs by run date). */
export function wardStats(d: Data, r: Range): Record<string, WardStat> {
  return memo(d.bills, `ws${rk(r)}|${d.payments.length}|${d.runs.length}|${d.complaints.length}|${d.premises.length}|${d.cases.length}|${d.clock.slice(0, 13)}`, () => {
    const now = ts(d.clock);
    const out: Record<string, WardStat> = {};
    for (const w of d.wards)
      out[w.id] = { wardId: w.id, live: !!w.liveFrom && ts(w.liveFrom) <= now, premises: 0, verified: 0, unverified: 0, dupes: 0, est: w.estPremises, enumeration: 0, bills: 0, paidBills: 0, paidPct: 0, billed: 0, collected: 0, arrears: 0, arrearsCount: 0, openComplaints: 0, complaints: 0, runs: 0, onTime: 0, missed: 0, onTimePct: 0, pickupT: 0, cases: 0, allocated: 0, gaps: [] };
    const catsPresent: Record<string, Set<Category>> = {};
    for (const p of d.premises) {
      const s = out[p.wardId];
      if (p.status === "inactive") continue;
      if (p.status === "duplicate_review") { s.dupes++; continue; }
      s.premises++;
      if (p.status === "verified") s.verified++;
      else s.unverified++;
      (catsPresent[p.wardId] ??= new Set()).add(p.category);
    }
    const premWard: Record<string, string> = {};
    for (const p of d.premises) premWard[p.id] = p.wardId;
    for (const b of d.bills) {
      const s = out[premWard[b.premisesId]];
      if (!s) continue;
      if (within(b.issuedAt, r)) {
        s.bills++;
        s.billed += b.amount;
        if (b.status === "paid") s.paidBills++;
      }
      if (b.status === "overdue") { s.arrears += b.amount; s.arrearsCount++; }
    }
    for (const p of d.payments) if (p.status === "verified" && within(p.at, r)) out[p.wardId].collected += p.amount;
    for (const c of d.complaints) {
      const s = out[c.wardId];
      if (c.status !== "resolved" && c.status !== "closed") s.openComplaints++;
      if (within(c.at, r)) s.complaints++;
    }
    const from = r.from.getTime(), to = r.to.getTime();
    for (const run of d.runs) {
      const t = ts(run.date + "T12:00:00");
      if (t < from || t > to || run.status === "scheduled") continue;
      const s = out[run.wardId];
      s.runs++;
      if (run.status === "on_time") s.onTime++;
      if (run.status === "missed") s.missed++;
      s.pickupT += run.weightKg / 1000;
    }
    for (const c of d.cases) if (within(c.at, r)) out[c.wardId].cases++;
    const act = activeAllocations(d);
    for (const w of d.wards) {
      const s = out[w.id];
      s.enumeration = s.est ? Math.min(1, s.premises / s.est) : 0;
      s.paidPct = s.bills ? s.paidBills / s.bills : 0;
      s.onTimePct = s.runs ? s.onTime / s.runs : 0;
      const cats = catsPresent[w.id] ?? new Set<Category>();
      for (const c of CATEGORIES) {
        const a = act.get(`${w.id}|${c}`);
        if (a) s.allocated++;
        if (!a && cats.has(c) && (c === "residential" || c === "commercial" || c === "market")) s.gaps.push(c);
      }
      // allocated to a suspended PSP → gap too (flagged for reassignment)
      for (const c of ["residential", "commercial"] as Category[]) {
        const a = act.get(`${w.id}|${c}`);
        const p = a && d.psps.find((x) => x.id === a.pspId);
        if (p && p.licence.status === "suspended" && cats.has(c)) s.gaps.push(c);
      }
    }
    return out;
  });
}

export interface Kpis {
  premises: number;
  verified: number;
  est: number;
  liveWards: number;
  wards: number;
  coveredWards: number;
  gapWards: number;
  billed: number;
  bills: number;
  paidBills: number;
  paidPct: number;
  collected: number;
  pspShare: number;
  agencyShare: number;
  eCharge: number;
  waived: number;
  digitalShare: number;
  arrears: number;
  openComplaints: number;
  complaints: number;
  complaintsClosedInSla: number;
  complaintsClosed: number;
  slaRate: number;
  runs: number;
  onTime: number;
  missed: number;
  onTimePct: number;
  pickupT: number;
  gateT: number;
  variance: number;
  cases: number;
  openCases: number;
  casesWithOutcome: number;
  casesClosed: number;
  settled: number;
  unsettled: number;
  byChannel: Record<string, number>;
  byCategory: Record<Category, number>;
}

export function kpis(d: Data, r: Range, scope: Scope = null): Kpis {
  const sk = scope ? [...scope].sort().join(",").slice(0, 200) + scope.size : "all";
  return memo(d.payments, `k${rk(r)}|${sk}|${d.bills.length}|${d.runs.length}|${d.complaints.length}|${d.cases.length}|${d.gateLogs.length}|${d.clock.slice(0, 13)}`, () => {
    const ws = wardStats(d, r);
    const inScope = (w: string) => !scope || scope.has(w);
    const k: Kpis = { premises: 0, verified: 0, est: 0, liveWards: 0, wards: 0, coveredWards: 0, gapWards: 0, billed: 0, bills: 0, paidBills: 0, paidPct: 0, collected: 0, pspShare: 0, agencyShare: 0, eCharge: 0, waived: 0, digitalShare: 0, arrears: 0, openComplaints: 0, complaints: 0, complaintsClosedInSla: 0, complaintsClosed: 0, slaRate: 0, runs: 0, onTime: 0, missed: 0, onTimePct: 0, pickupT: 0, gateT: 0, variance: 0, cases: 0, openCases: 0, casesWithOutcome: 0, casesClosed: 0, settled: 0, unsettled: 0, byChannel: {}, byCategory: { residential: 0, commercial: 0, market: 0, institutional: 0, industrial: 0 } };
    for (const s of Object.values(ws)) {
      if (!inScope(s.wardId)) continue;
      k.wards++;
      k.premises += s.premises;
      k.verified += s.verified;
      k.est += s.est;
      if (s.live) k.liveWards++;
      if (s.allocated && !s.gaps.length) k.coveredWards++;
      if (s.gaps.length) k.gapWards++;
      k.billed += s.billed;
      k.bills += s.bills;
      k.paidBills += s.paidBills;
      k.arrears += s.arrears;
      k.openComplaints += s.openComplaints;
      k.complaints += s.complaints;
      k.runs += s.runs;
      k.onTime += s.onTime;
      k.missed += s.missed;
      k.pickupT += s.pickupT;
      k.cases += s.cases;
    }
    let digital = 0;
    for (const p of d.payments) {
      if (p.status !== "verified" || !within(p.at, r) || !inScope(p.wardId)) continue;
      k.collected += p.amount;
      k.pspShare += p.pspShare;
      k.agencyShare += p.agencyShare;
      k.eCharge += p.eCharge;
      if (!p.channel.startsWith("field")) {
        digital += p.amount;
        if (!p.eCharge) k.waived++;
        if (p.settlementId) k.settled += p.pspShare;
        else k.unsettled += p.pspShare;
      }
      k.byChannel[p.channel] = (k.byChannel[p.channel] ?? 0) + p.amount;
      k.byCategory[p.category] += p.amount;
    }
    k.digitalShare = k.collected ? digital / k.collected : 0;
    k.paidPct = k.bills ? k.paidBills / k.bills : 0;
    k.onTimePct = k.runs ? k.onTime / k.runs : 0;
    for (const c of d.complaints) {
      if (!inScope(c.wardId) || !c.resolvedAt || !within(c.resolvedAt, r)) continue;
      k.complaintsClosed++;
      if (ts(c.resolvedAt) <= ts(c.dueAt)) k.complaintsClosedInSla++;
    }
    k.slaRate = k.complaintsClosed ? k.complaintsClosedInSla / k.complaintsClosed : 0;
    const wardOfSite = (pspId?: string) => pspId;
    void wardOfSite;
    let pickT = 0;
    for (const g of d.gateLogs) if (!g.refused && within(g.at, r)) k.gateT += g.weightT;
    for (const run of d.runs) if (run.status !== "scheduled" && within(run.date + "T12:00:00", r) && ts(run.date) >= Date.parse("2026-09-01")) pickT += run.weightKg / 1000;
    k.variance = pickT ? (pickT - k.gateT) / pickT : 0;
    for (const c of d.cases) {
      if (!inScope(c.wardId)) continue;
      if (c.status !== "resolved") k.openCases++;
      else {
        k.casesClosed++;
        if (c.outcome) k.casesWithOutcome++;
      }
    }
    return k;
  });
}

/** Per-PSP KPIs and scorecard (FR-140). */
export interface PspStat {
  pspId: string;
  wards: number;
  premises: number;
  capacityUse: number;
  runs: number;
  onTimePct: number;
  missed: number;
  confirmRate: number;
  complaints: number;
  complaintRate: number; // per 100 premises
  disputes: number;
  disputeRate: number; // per 100 runs
  pickupT: number;
  gateT: number;
  reconScore: number; // 1 - |variance|
  variance: number;
  collected: number;
  pspShare: number;
  settled: number;
  pending: number;
  settlementAccuracy: number;
  overdueRemit: number;
  score: number;
}
export function pspStats(d: Data, r: Range): Record<string, PspStat> {
  return memo(d.runs, `ps${rk(r)}|${d.payments.length}|${d.gateLogs.length}|${d.complaints.length}|${d.allocations.length}|${d.disputes.length}|${d.clock.slice(0, 13)}`, () => {
    const out: Record<string, PspStat> = {};
    for (const p of d.psps) out[p.id] = { pspId: p.id, wards: 0, premises: 0, capacityUse: 0, runs: 0, onTimePct: 0, missed: 0, confirmRate: 0, complaints: 0, complaintRate: 0, disputes: 0, disputeRate: 0, pickupT: 0, gateT: 0, reconScore: 1, variance: 0, collected: 0, pspShare: 0, settled: 0, pending: 0, settlementAccuracy: 1, overdueRemit: 0, score: 0 };
    const act = activeAllocations(d);
    const wardsBy: Record<string, Set<string>> = {};
    act.forEach((a) => (wardsBy[a.pspId] ??= new Set()).add(a.wardId));
    for (const p of d.premises) {
      if (p.status === "inactive" || p.status === "duplicate_review") continue;
      const a = act.get(`${p.wardId}|${p.category}`);
      if (a) out[a.pspId].premises++;
    }
    let onTime: Record<string, number> = {}, served: Record<string, number> = {}, confirmed: Record<string, number> = {};
    onTime = {}; served = {}; confirmed = {};
    const gateStart = Date.parse("2026-09-01");
    const pickAfterGate: Record<string, number> = {};
    for (const run of d.runs) {
      if (run.status === "scheduled" || !within(run.date + "T12:00:00", r)) continue;
      const s = out[run.pspId];
      s.runs++;
      if (run.status === "on_time") onTime[run.pspId] = (onTime[run.pspId] ?? 0) + 1;
      if (run.status === "missed") s.missed++;
      s.pickupT += run.weightKg / 1000;
      if (ts(run.date) >= gateStart) pickAfterGate[run.pspId] = (pickAfterGate[run.pspId] ?? 0) + run.weightKg / 1000;
      served[run.pspId] = (served[run.pspId] ?? 0) + run.served;
      confirmed[run.pspId] = (confirmed[run.pspId] ?? 0) + run.residentConfirmed;
    }
    for (const g of d.gateLogs) if (g.pspId && !g.refused && within(g.at, r)) out[g.pspId].gateT += g.weightT;
    for (const c of d.complaints) if (c.pspId && within(c.at, r) && out[c.pspId]) out[c.pspId].complaints++;
    for (const x of d.disputes) if (within(x.raisedAt, r) && out[x.pspId]) out[x.pspId].disputes++;
    for (const p of d.payments) {
      if (p.status !== "verified" || !within(p.at, r)) continue;
      const s = out[p.pspId];
      s.collected += p.amount;
      s.pspShare += p.pspShare;
      if (!p.channel.startsWith("field")) {
        if (p.settlementId) s.settled += p.pspShare;
        else s.pending += p.pspShare;
      }
    }
    const now = ts(d.clock);
    for (const b of d.batches) if (!b.remittedAt && ts(b.remitDueAt) < now) out[b.pspId].overdueRemit++;
    for (const p of d.psps) {
      const s = out[p.id];
      s.wards = wardsBy[p.id]?.size ?? 0;
      s.capacityUse = p.capacity ? s.premises / p.capacity : 0;
      s.onTimePct = s.runs ? (onTime[p.id] ?? 0) / s.runs : 0;
      s.confirmRate = served[p.id] ? (confirmed[p.id] ?? 0) / served[p.id] : 0;
      s.complaintRate = s.premises ? (s.complaints / s.premises) * 100 : 0;
      s.disputeRate = s.runs ? (s.disputes / s.runs) * 100 : 0;
      const pa = pickAfterGate[p.id] ?? 0;
      s.variance = pa ? (pa - s.gateT) / pa : 0;
      s.reconScore = pa ? Math.max(0, 1 - Math.abs(s.variance)) : 1;
      // settled digital share due before the last settlement cut-off
      const due = s.settled + s.pending;
      s.settlementAccuracy = due ? Math.min(1, s.settled / due + 0.02) : 1;
      s.score = s.runs ? Math.round(100 * (0.35 * s.onTimePct + 0.15 * Math.min(1, s.confirmRate * 1.8) + 0.15 * Math.max(0, 1 - s.complaintRate / 10) + 0.1 * Math.max(0, 1 - s.disputeRate / 10) + 0.15 * s.reconScore + 0.1 * s.settlementAccuracy) - s.overdueRemit * 3) : 0;
    }
    return out;
  });
}

/** Gap alerts (FR-033): wards with premises but no active PSP for a category, and PSPs over capacity. */
export function gapAlerts(d: Data, r: Range) {
  const ws = wardStats(d, r);
  const ps = pspStats(d, r);
  const wards = Object.values(ws).filter((s) => s.gaps.length).map((s) => ({ wardId: s.wardId, gaps: [...new Set(s.gaps)], premises: s.premises }));
  const over = d.psps.filter((p) => ps[p.id].capacityUse > 1).map((p) => ({ pspId: p.id, use: ps[p.id].capacityUse }));
  return { wards, over };
}

export const sumBy = <X,>(xs: X[], f: (x: X) => number) => xs.reduce((a, x) => a + f(x), 0);
