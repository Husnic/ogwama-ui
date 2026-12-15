"use client";

import { addDays, formatISO } from "date-fns";
import { useMemo } from "react";
import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import { CATEGORY_META, COMPLAINT_META, OFFENCES, PSP_CHECKLIST, PSP_DOCS } from "./catalog";
import { feeLines, split } from "./fees";
import { M_PER_UNIT, pointInWard, unproject } from "./geo";
import { COLLECTIONS, advance, generateWorld, ensureDemoRun, mulberry32, ownerFor, seedPortal, type World } from "./sim";
import type { Account, AccountRole, ParentType, Vehicle, AuditEntry, CaseOutcome, Category, Channel, Complaint, ComplaintChannel, ComplaintStatus, ComplaintType, Notification, Owner, Premises, Role, Settings, Staff } from "./types";

/* ── IndexedDB persistence (the seeded world is ~14MB; localStorage is too small/slow) ── */
const DB = "ogwama-insider";
const idb = () =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const kv = {
  get: async <V,>(k: string) => {
    const db = await idb();
    return new Promise<V | null>((res) => {
      const q = db.transaction("kv").objectStore("kv").get(k);
      q.onsuccess = () => res((q.result as V) ?? null);
      q.onerror = () => res(null);
    });
  },
  set: async (k: string, v: unknown) => {
    const db = await idb();
    return new Promise<void>((res) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(v, k);
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    });
  },
  del: async (k: string) => {
    const db = await idb();
    db.transaction("kv", "readwrite").objectStore("kv").delete(k);
  },
};
let pending: unknown = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastWrite = 0;
const storage: PersistStorage<Persisted> = {
  getItem: async (name) => kv.get(name),
  setItem: (name, value) => {
    // throttle: at most one write every 1.5s, always flush the latest
    pending = value;
    if (timer) return;
    const wait = Math.max(250, 1500 - (Date.now() - lastWrite));
    timer = setTimeout(async () => {
      timer = null;
      lastWrite = Date.now();
      const v = pending;
      pending = null;
      try {
        await kv.set(name, v);
      } catch (e) {
        console.warn("[ogwama] could not persist", e);
      }
    }, wait);
  },
  removeItem: (name) => kv.del(name),
};

/* ── State ─────────────────────────────────────────────────────────── */
interface Meta {
  seededAt: string | null;
  userId: string | null;
  /** signed-in partner portal account (PSP, vendor, estate/CDC, industry, dump-site gate) */
  partnerId: string | null;
  live: boolean;
  speed: number; // simulated minutes per tick
}
type Persisted = World & Meta;

type Result = { ok: true; id?: string } | { ok: false; error: string };

/** Public self-registration from /register (FR-003, FR-010, FR-020). */
export interface Registration {
  kind: "psp" | "vendor" | "industry" | "parent";
  org: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  wardId?: string;
  lgaBase?: string;
  cac?: string;
  tin?: string;
  categories?: Category[];
  materials?: string[];
  sector?: string;
  parentType?: ParentType;
  units?: number;
  bulkPay?: boolean;
  monthlyKg?: number;
  docs?: string[]; // doc types attached
  bankName?: string;
  account?: string;
}
export const MANDATORY_DOCS = ["cac", "procurement", "tax", "vehicles"];

interface Actions {
  seed(): void;
  reset(): void;
  login(id: string): void;
  logout(): void;
  setLive(on: boolean): void;
  setSpeed(m: number): void;
  tick(minutes?: number): void;
  advanceDays(n: number): void;
  catchUp(): void;
  markRead(ids: string[]): void;

  // M04 service areas
  allocate(wardId: string, category: Category, pspId: string, reason: string): Result;
  requestReassign(wardId: string, category: Category, toPspId: string, reason: string): Result;
  decideRequest(id: string, approve: boolean): Result;
  overrideAllocate(wardId: string, category: Category, pspId: string, reason: string): Result;
  // M02 PSPs
  verifyPsp(pspId: string, checklist: Record<string, boolean>): Result;
  decidePsp(pspId: string, approve: boolean, reason: string): Result;
  setVehicleInspection(vehicleId: string, status: "passed" | "due" | "failed"): void;
  // M05 premises
  enumerate(p: Pick<Premises, "wardId" | "category" | "name" | "address" | "units" | "phone" | "parentId"> & { xy?: [number, number]; owner?: Owner }): Result;
  verifyPremises(id: string): void;
  resolveDuplicate(id: string, merge: boolean): void;
  replaceSticker(id: string, reason: string): void;
  // M06 finance
  runSettlement(): Result;
  resolveRecon(id: string, note: string): void;
  approveBatch(id: string): Result;
  recordRemittance(id: string): void;
  clearBlock(pspId: string): void;
  requestRefund(paymentId: string, reason: string): Result;
  decideRefund(id: string, approve: boolean): Result;
  replayWebhook(paymentId: string): void;
  sendReminders(premisesIds: string[]): void;
  // M16 tariffs & splits
  proposeTariff(category: Category, amountNaira: number, from: string, note: string): Result;
  proposeSplit(category: Category, pspPct: number, from: string, note: string): Result;
  approveChange(kind: "tariff" | "split", id: string): Result;
  rejectChange(kind: "tariff" | "split", id: string): Result;
  updateSettings(patch: Partial<Settings>, text: string): void;
  // M07 pickups
  decideDispute(id: string, upheld: boolean, decision: string): Result;
  // M09 complaints
  logComplaint(c: { type: ComplaintType; channel: ComplaintChannel; wardId: string; premisesId?: string; text: string; anonymous: boolean }): string;
  assignComplaint(id: string, ownerId: string): void;
  setComplaintStatus(id: string, status: ComplaintStatus, note: string): void;
  // M10 gate
  logGate(siteId: string, plate: string, weightT: number, load: Category | "mixed", gatekeeper?: string): Result;
  // M11 enforcement
  captureCase(c: { offenceId: string; wardId: string; offender?: string; premisesId?: string; evidence: number; witnesses: number }): string;
  caseStep(id: string, note?: string): Result;
  caseOutcome(id: string, outcome: CaseOutcome, note: string): Result;
  // M03 compliance
  designateVendor(industryId: string, vendorId: string, on: boolean): void;
  confirmManifest(id: string): void;
  // M12 outreach
  logOutreach(o: { wardId: string; audience: string; reached: number; followUpEnumeration: boolean }): void;
  // M16 staff
  upsertStaff(s: Staff): void;
  // Partner portal (FR-003)
  loginPartner(accountId: string): void;
  register(r: Registration): Result;
  addAccount(a: { name: string; email: string; phone: string; role: AccountRole }): Result;
  removeAccount(id: string): Result;
  pspRenew(pspId: string): Result;
  addVehicle(pspId: string, v: Pick<Vehicle, "plate" | "type" | "capacityT" | "chassis" | "driver">): Result;
  publishSchedule(allocId: string, days: number[], window: [number, number]): Result;
  confirmRun(runId: string, served: number, weightKg: number, reason?: string): Result;
  respondDispute(id: string, text: string): Result;
  vendorRenew(vendorId: string): Result;
  openManifest(m: { industryId: string; vendorId: string; material: string; weightKg: number; by: "industry" | "vendor" }): Result;
  confirmManifestAs(id: string, side: "industry" | "vendor"): Result;
  linkPremises(parentId: string, pid: string): Result;
  unlinkPremises(premisesId: string): Result;
  bulkPay(parentId: string, amountNaira: number, premisesIds: string[]): Result;
  sendNotice(parentId: string, title: string, text: string, channels: ("sms" | "whatsapp" | "email")[]): Result;
  gateCorrect(logId: string, weightT: number, reason: string): Result;
  registerScavenger(siteId: string, name: string): Result;
  scavengerSeen(id: string): void;
  // staff approvals for self-registrations
  decideVendor(id: string, approve: boolean, reason: string): Result;
  decideIndustry(id: string, approve: boolean, o: { pspId?: string; vendorIds?: string[]; reason?: string }): Result;
  enlistIndustry(i: { name: string; sector: string; wardId: string; contact: string; email: string; phone: string; address: string; monthlyRecyclableKg: number; pspId: string; vendorIds: string[] }): Result;
  decideParent(id: string, approve: boolean, reason: string): Result;
  // M08 resident (QR page simulation)
  residentPay(premisesId: string, channel: Channel): Result;
  residentConfirm(runId: string, premisesId: string, ok: boolean, reason?: string): void;
}

export type Store = Persisted & Actions;
const emptyWorld = (): World => ({
  clock: formatISO(new Date()), seq: 1, settings: {} as Settings,
  ...(Object.fromEntries(COLLECTIONS.map((k) => [k, []])) as unknown as Omit<World, "clock" | "seq" | "settings">),
});
const META: Meta = { seededAt: null, userId: null, partnerId: null, live: false, speed: 10 };
const T = (s: string) => Date.parse(s);
const rng = mulberry32(Date.now() % 1e9);
let ctr = 0;

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const now = () => T(get().clock);
      const stamp = () => formatISO(new Date(now()));
      const me = () => get().staff.find((s) => s.id === get().userId);
      const uid = (p: string) => `${p}${Date.now().toString(36)}${(ctr++).toString(36)}u`;
      const log = (action: string, entity: string, entityId: string, detail?: string, before?: string, after?: string): AuditEntry => ({ id: uid("l"), at: stamp(), by: get().userId ?? get().partnerId ?? "system", action, entity, entityId, detail, before, after });
      const audit = (...a: Parameters<typeof log>) => set((s) => ({ audit: [log(...a), ...s.audit] }));
      const notify = (to: Notification["to"], text: string, tone: Notification["tone"] = "info", href?: string) => set((s) => ({ notifications: [{ id: uid("n"), at: stamp(), to, text, tone, href }, ...s.notifications] }));
      const err = (error: string): Result => ({ ok: false, error });
      const fresh = () => {
        const s = get();
        const w = { ...s } as unknown as World;
        for (const k of COLLECTIONS) (w as unknown as Record<string, unknown[]>)[k] = [...(s as unknown as Record<string, unknown[]>)[k]];
        w.psps = w.psps.map((p) => ({ ...p }));
        return w;
      };
      const commit = (w: World) => set(Object.fromEntries([...COLLECTIONS.map((k) => [k, w[k]]), ["clock", w.clock], ["seq", w.seq]]) as Partial<Store>);
      const activeAlloc = (wardId: string, category: Category) => get().allocations.find((a) => a.wardId === wardId && a.category === category && !a.to && T(a.from) <= now());
      const pspAllocatable = (pspId: string) => {
        const p = get().psps.find((x) => x.id === pspId);
        if (!p) return "Unknown PSP";
        const st = licenceState(p, now(), get().settings);
        if (st === "pending" || st === "rejected") return `${p.name} has no approved licence yet`;
        if (st === "grace" || st === "suspended") return `${p.name}'s licence has expired — it cannot receive new allocations (FR-013)`;
        return null;
      };
      const reallocate = (wardId: string, category: Category, pspId: string, reason: string, override?: { reason: string; approvedBy: string }) => {
        const at = stamp();
        const cur = activeAlloc(wardId, category);
        const tmpl = cur ?? get().allocations.find((a) => a.wardId === wardId) ?? { days: [1, 4], window: [6, 10] as [number, number] };
        set((s) => ({
          allocations: [
            ...s.allocations.map((a) => (a === cur ? { ...a, to: at } : a)),
            { id: uid("al"), wardId, category, pspId, from: at, by: get().userId!, reason, override, days: tmpl.days, window: tmpl.window },
          ],
        }));
        // re-point open bills for the ward/category so new bills & settlement follow the PSP
        return cur;
      };

      const makeIndustrialPremises = (wardId: string, name: string, address: string, phone: string, contact: string, email?: string): Premises => {
        const w = get().wards.find((x) => x.id === wardId)!;
        const xy = pointInWard(wardId, rng);
        const n = get().premises.filter((x) => x.wardId === wardId).length + 1;
        return {
          id: uid("pr"), pid: `OG-${w.code.replace("-", "")}-${String(n).padStart(5, "0")}`, wardId, category: "industrial", name, address: address || `Industrial layout, ${w.name}`,
          postcode: `1${String(Math.round(xy[0] * 7)).padStart(5, "0")}`, xy, gps: unproject(xy), occupants: 40, units: 1, status: "unverified", enumeratedAt: stamp(), enumeratedBy: get().userId ?? "portal",
          phone, owner: { name, phone, email, occupies: true, billTo: "owner" },
        };
      };

      return {
        ...emptyWorld(),
        ...META,
        seed: () => {
          const w = generateWorld(new Date());
          set({ ...w, ...META, seededAt: formatISO(new Date()), userId: get().userId });
        },
        reset: () => {
          const keep = get().userId;
          const w = generateWorld(new Date());
          const keepP = get().partnerId;
          set({ ...w, ...META, seededAt: formatISO(new Date()), userId: keep && w.staff.some((s) => s.id === keep) ? keep : null, partnerId: keepP && w.accounts.some((a) => a.id === keepP) ? keepP : null });
        },
        login: (id) => {
          set({ userId: id, partnerId: null });
          audit("signed in", "session", id);
        },
        logout: () => set({ userId: null, partnerId: null, live: false }),
        setLive: (on) => set({ live: on }),
        setSpeed: (m) => set({ speed: m }),
        tick: (minutes) => {
          const w = fresh();
          advance(w, now() + (minutes ?? get().speed) * 60_000, { rnd: rng, live: true });
          commit(w);
        },
        advanceDays: (n) => {
          const w = fresh();
          advance(w, now() + n * 86_400_000, { rnd: rng, live: true });
          commit(w);
          audit(`advanced simulation ${n} day${n > 1 ? "s" : ""}`, "simulation", "clock");
        },
        catchUp: () => {
          const w = fresh();
          const behind = now() < Date.now();
          if (behind) advance(w, Date.now(), { rnd: rng, live: false });
          if (ensureDemoRun(w, T(w.clock)) || behind) commit(w);
        },
        markRead: (ids) => set((s) => ({ notifications: s.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) })),

        /* ── Service areas ── */
        allocate: (wardId, category, pspId, reason) => {
          const cur = activeAlloc(wardId, category);
          if (cur && cur.pspId !== pspId) return err(`Blocked by no-overlap rule: ${get().psps.find((p) => p.id === cur.pspId)?.name} already serves this ward for ${CATEGORY_META[category].label.toLowerCase()}. Request an override from the Operations Director.`);
          if (cur) return err("This PSP is already allocated here.");
          const bad = pspAllocatable(pspId);
          if (bad) return err(bad);
          reallocate(wardId, category, pspId, reason);
          audit("allocated ward", "allocation", wardId, `${CATEGORY_META[category].label} → ${get().psps.find((p) => p.id === pspId)?.name}`, "unallocated", pspId);
          return { ok: true };
        },
        requestReassign: (wardId, category, toPspId, reason) => {
          const bad = pspAllocatable(toPspId);
          if (bad) return err(bad);
          if (!reason.trim()) return err("A reason is required.");
          const id = uid("rq");
          set((s) => ({ requests: [{ id, wardId, category, fromPspId: activeAlloc(wardId, category)?.pspId, toPspId, reason, requestedBy: get().userId!, requestedAt: stamp(), status: "pending" }, ...s.requests] }));
          notify("OPS_DIRECTOR", `Reassignment request for ward ${get().wards.find((w) => w.id === wardId)?.name} awaits your override`, "warning", `/map?ward=${wardId}`);
          audit("requested reassignment", "allocation", wardId, reason);
          return { ok: true, id };
        },
        decideRequest: (id, approve) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r || r.status !== "pending") return err("Request not pending.");
          if (r.requestedBy === get().userId) return err("Segregation of duties: you cannot approve a request you raised.");
          if (approve) {
            const bad = pspAllocatable(r.toPspId);
            if (bad) return err(bad);
            const prev = reallocate(r.wardId, r.category, r.toPspId, r.reason, { reason: r.reason, approvedBy: get().userId! });
            audit("approved allocation override", "allocation", r.wardId, r.reason, prev?.pspId, r.toPspId);
          } else audit("rejected allocation override", "allocation", r.wardId, r.reason);
          set((s) => ({ requests: s.requests.map((x) => (x.id === id ? { ...x, status: approve ? "approved" : "rejected", decidedBy: get().userId!, decidedAt: stamp() } : x)) }));
          return { ok: true };
        },
        overrideAllocate: (wardId, category, pspId, reason) => {
          if (!reason.trim()) return err("Overrides need a recorded reason.");
          const bad = pspAllocatable(pspId);
          if (bad) return err(bad);
          const prev = reallocate(wardId, category, pspId, reason, { reason, approvedBy: get().userId! });
          audit("override reallocation", "allocation", wardId, reason, prev?.pspId ?? "none", pspId);
          return { ok: true };
        },

        /* ── PSP licensing ── */
        verifyPsp: (pspId, checklist) => {
          const p = get().psps.find((x) => x.id === pspId);
          if (!p?.application) return err("No application");
          if (p.docs.some((d) => d.status === "missing")) return err("Mandatory documents are missing — submission is blocked until uploaded (FR-010).");
          if (!Object.values(checklist).every(Boolean)) return err("Complete every checklist item, or reject with a reason.");
          set((s) => ({ psps: s.psps.map((x) => (x.id === pspId ? { ...x, docs: x.docs.map((d) => ({ ...d, status: "verified" as const })), application: { ...x.application!, checklist, verifiedBy: get().userId!, verifiedAt: stamp() } } : x)) }));
          notify("OPS_DIRECTOR", `${p.name}: verification complete — ready for licence decision`, "info", `/psps/${pspId}`);
          audit("verified PSP checklist", "psp", pspId, p.name);
          return { ok: true };
        },
        decidePsp: (pspId, approve, reason) => {
          const p = get().psps.find((x) => x.id === pspId);
          if (!p?.application) return err("No application");
          if (!p.application.verifiedBy && approve) return err("Operations verification must be completed first.");
          if (p.application.verifiedBy === get().userId) return err("Segregation of duties: the verifying officer cannot also approve.");
          if (!approve && !reason.trim()) return err("Give a reason for rejection.");
          const at = now();
          const renewal = p.application.kind === "renewal";
          const base = renewal ? Math.max(at, T(p.licence.expiresAt)) : at;
          set((s) => ({
            psps: s.psps.map((x) =>
              x.id !== pspId ? x : {
                ...x,
                application: { ...x.application!, decision: approve ? "approved" : "rejected", decidedBy: get().userId!, decidedAt: stamp(), reason },
                licence: approve
                  ? { ...x.licence, no: renewal ? x.licence.no : `OGWAMA/PSP/${new Date(at).getFullYear()}/${x.code.slice(4)}`, status: "active", issuedAt: formatISO(new Date(base)), expiresAt: formatISO(addDays(new Date(base), 365)), paidAt: stamp() }
                  : { ...x.licence, status: renewal ? x.licence.status : "rejected" },
                bank: approve && !x.bank.subaccount ? { ...x.bank, subaccount: `ACCT_${pspId}og` } : x.bank,
              },
            ),
          }));
          audit(approve ? (renewal ? "approved licence renewal" : "approved PSP licence") : "rejected PSP application", "psp", pspId, `${p.name}${reason ? ` · ${reason}` : ""}`, p.licence.status, approve ? "active" : "rejected");
          return { ok: true };
        },
        setVehicleInspection: (vehicleId, status) => {
          set((s) => ({ vehicles: s.vehicles.map((v) => (v.id === vehicleId ? { ...v, inspection: status, inspectedAt: stamp() } : v)) }));
          audit(`vehicle inspection ${status}`, "vehicle", vehicleId, get().vehicles.find((v) => v.id === vehicleId)?.plate);
        },

        /* ── Premises ── */
        enumerate: (p) => {
          const w = get().wards.find((x) => x.id === p.wardId)!;
          // field app supplies the officer's pin; scripted/demo calls fall back to a random point in the ward
          const xy = p.xy ?? pointInWard(p.wardId, rng);
          const n = get().premises.filter((x) => x.wardId === p.wardId).length + 1;
          // duplicate detection: same ward, within radius, similar address or name (FR-042)
          const r = get().settings.duplicateRadiusM / M_PER_UNIT;
          // pinned records use the configured radius exactly; unpinned (random) ones keep a loose ~800 m net
          const near = get().premises.find((x) => x.wardId === p.wardId && x.status !== "inactive" && (x.name.toLowerCase() === p.name.toLowerCase() || x.address.toLowerCase() === p.address.toLowerCase()) && Math.hypot(x.xy[0] - xy[0], x.xy[1] - xy[1]) < (p.xy ? r : Math.max(r, 3)));
          const id = uid("pr");
          const prem: Premises = {
            id, pid: `OG-${w.code.replace("-", "")}-${String(n).padStart(5, "0")}`, wardId: p.wardId, category: p.category, name: p.name, address: p.address,
            postcode: `1${String(Math.round(xy[0] * 7)).padStart(5, "0")}`, xy, gps: unproject(xy), occupants: p.units * 5, units: p.units, parentId: p.parentId || undefined,
            status: near ? "duplicate_review" : "unverified", duplicateOf: near?.id, enumeratedAt: stamp(), enumeratedBy: get().userId!, phone: p.phone,
            owner: p.owner ?? { name: p.name, phone: p.phone, occupies: true, billTo: "occupant" },
          };
          set((s) => ({ premises: [...s.premises, prem] }));
          audit("enumerated premises", "premises", id, `${prem.pid} · ${p.name}${near ? " · flagged as possible duplicate" : ""}`);
          return { ok: true, id };
        },
        verifyPremises: (id) => {
          set((s) => ({ premises: s.premises.map((p) => (p.id === id ? { ...p, status: "verified", verifiedAt: stamp(), sticker: p.sticker ?? { batch: `QR-${stamp().slice(2, 7).replace("-", "")}-NEW`, issuedAt: stamp(), status: "active" } } : p)) }));
          audit("verified premises", "premises", id, get().premises.find((p) => p.id === id)?.pid, "unverified", "verified");
        },
        resolveDuplicate: (id, merge) => {
          const p = get().premises.find((x) => x.id === id)!;
          set((s) => ({ premises: s.premises.map((x) => (x.id === id ? { ...x, status: merge ? "inactive" : "unverified", duplicateOf: merge ? x.duplicateOf : undefined } : x)) }));
          audit(merge ? "merged duplicate premises" : "kept as distinct premises", "premises", id, `${p.pid}${merge ? ` → ${get().premises.find((x) => x.id === p.duplicateOf)?.pid}` : ""}`);
        },
        replaceSticker: (id, reason) => {
          set((s) => ({
            premises: s.premises.map((p) => (p.id === id ? { ...p, sticker: { batch: `QR-REPL-${stamp().slice(2, 10).replace(/-/g, "")}`, issuedAt: stamp(), status: "active", replacements: [...(p.sticker?.replacements ?? []), { at: stamp(), reason }] } } : p)),
          }));
          audit("replaced QR sticker", "premises", id, reason);
        },

        /* ── Finance ── */
        runSettlement: () => {
          const s = get();
          const cutoff = now();
          const byPsp = new Map<string, number[]>();
          s.payments.forEach((p, i) => !p.settlementId && p.status === "verified" && !p.channel.startsWith("field") && T(p.at) < cutoff && (byPsp.get(p.pspId) ?? byPsp.set(p.pspId, []).get(p.pspId)!).push(i));
          if (!byPsp.size) return err("Nothing to settle — all verified digital payments are already settled.");
          const payments = [...s.payments];
          const settlements = [...s.settlements];
          byPsp.forEach((idxs, pspId) => {
            const sid = uid("s");
            let amount = 0, from = Infinity;
            idxs.forEach((i) => {
              amount += payments[i].pspShare;
              from = Math.min(from, T(payments[i].at));
              payments[i] = { ...payments[i], settlementId: sid };
            });
            settlements.push({ id: sid, no: `STL-${stamp().slice(2, 10).replace(/-/g, "")}-${pspId.slice(3)}`, pspId, date: stamp(), periodFrom: formatISO(new Date(from)), periodTo: stamp(), amount, count: idxs.length, status: "paid", paidAt: stamp() });
          });
          set({ payments, settlements });
          audit("ran settlement calendar", "settlement", "run", `${byPsp.size} PSPs`);
          return { ok: true };
        },
        resolveRecon: (id, note) => {
          set((s) => ({ recon: s.recon.map((x) => (x.id === id ? { ...x, status: "resolved", note } : x)) }));
          audit("resolved reconciliation exception", "recon", id, note);
        },
        approveBatch: (id) => {
          const b = get().batches.find((x) => x.id === id)!;
          if (b.lines.some((l) => !l.ok)) return err("Lines that match no bill must be resolved before approval (FR-067).");
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, status: "approved", approvedBy: get().userId!, approvedAt: stamp() } : x)) }));
          audit("approved field batch", "batch", id, b.no);
          return { ok: true };
        },
        recordRemittance: (id) => {
          const b = get().batches.find((x) => x.id === id)!;
          set((s) => ({ batches: s.batches.map((x) => (x.id === id ? { ...x, remittedAt: stamp(), remitEta: undefined } : x)) }));
          audit("matched remittance to batch", "batch", id, `${b.no} · ₦${(b.agencyDue / 100).toLocaleString()}`);
        },
        clearBlock: (pspId) => {
          set((s) => ({ psps: s.psps.map((p) => (p.id === pspId ? { ...p, remittanceBlocked: false } : p)) }));
          audit("cleared field-batch block", "psp", pspId, get().psps.find((p) => p.id === pspId)?.name, "blocked", "cleared");
        },
        requestRefund: (paymentId, reason) => {
          if (!reason.trim()) return err("A reason is required.");
          const p = get().payments.find((x) => x.id === paymentId)!;
          if (get().refunds.some((r) => r.paymentId === paymentId && r.status !== "rejected")) return err("A refund already exists for this payment.");
          set((s) => ({ refunds: [{ id: uid("rf"), paymentId, amount: p.amount, reason, requestedBy: get().userId!, requestedAt: stamp(), status: "pending" }, ...s.refunds] }));
          notify("FINANCE_APPROVER", `Refund request for ${p.ref} awaits approval`, "warning", "/finance?tab=refunds");
          audit("requested refund", "payment", paymentId, `${p.ref} · ${reason}`);
          return { ok: true };
        },
        decideRefund: (id, approve) => {
          const r = get().refunds.find((x) => x.id === id)!;
          if (r.requestedBy === get().userId) return err("Segregation of duties: you cannot approve a refund you requested.");
          set((s) => ({
            refunds: s.refunds.map((x) => (x.id === id ? { ...x, status: approve ? "approved" : "rejected", decidedBy: get().userId!, decidedAt: stamp() } : x)),
            ...(approve ? {
              payments: s.payments.map((p) => (p.id === r.paymentId ? { ...p, status: "reversed" as const } : p)),
              bills: s.bills.map((b) => (b.id === s.payments.find((p) => p.id === r.paymentId)?.billId ? { ...b, status: "open" as const, paidAt: undefined } : b)),
            } : {}),
          }));
          audit(approve ? "approved refund — settlement adjusts" : "rejected refund", "refund", id, r.reason);
          return { ok: true };
        },
        replayWebhook: (paymentId) => {
          set((s) => ({ payments: s.payments.map((p) => (p.id === paymentId ? { ...p, webhookHits: p.webhookHits + 1 } : p)) }));
          audit("duplicate webhook ignored (idempotent)", "payment", paymentId, get().payments.find((p) => p.id === paymentId)?.ref);
        },
        sendReminders: (ids) => {
          audit("sent arrears reminders", "premises", "bulk", `${ids.length} premises via SMS / WhatsApp`);
          notify("ALL", `${ids.length} arrears reminders queued (SMS / WhatsApp, English · Yorùbá · Pidgin)`, "good");
        },

        /* ── Tariffs & splits: two approvers, neither the proposer ── */
        proposeTariff: (category, amountNaira, from, note) => {
          if (amountNaira <= 0) return err("Enter an amount.");
          set((s) => ({ tariffs: [...s.tariffs, { id: uid("tf"), category, cycle: "monthly", amount: Math.round(amountNaira * 100), from, proposedBy: get().userId!, proposedAt: stamp(), approvals: [], status: "pending", note }] }));
          notify("FINANCE_APPROVER", `New ${category} tariff proposal needs two approvals`, "warning", "/settings?tab=tariffs");
          audit("proposed tariff", "tariff", category, note, undefined, `₦${amountNaira.toLocaleString()}`);
          return { ok: true };
        },
        proposeSplit: (category, pspPct, from, note) => {
          if (pspPct <= 0 || pspPct >= 100) return err("PSP share must be between 1 and 99%.");
          set((s) => ({ splits: [...s.splits, { id: uid("sp"), category, pspPct, from, proposedBy: get().userId!, proposedAt: stamp(), approvals: [], status: "pending", note }] }));
          notify("FINANCE_APPROVER", `New ${category} split-rule proposal needs two approvals`, "warning", "/settings?tab=tariffs");
          audit("proposed split rule", "split", category, note, undefined, `${pspPct}% PSP`);
          return { ok: true };
        },
        approveChange: (kind, id) => {
          const list = kind === "tariff" ? get().tariffs : get().splits;
          const x = list.find((t) => t.id === id)!;
          const u = get().userId!;
          if (x.proposedBy === u) return err("Segregation of duties: the proposer cannot approve.");
          if (x.approvals.some((a) => a.by === u)) return err("You have already approved — a second, different approver is required.");
          const approvals = [...x.approvals, { by: u, at: stamp() }];
          const status = approvals.length >= 2 ? "active" : "pending";
          const patch = (arr: typeof list) => arr.map((t) => (t.id === id ? { ...t, approvals, status } : t.category === x.category && status === "active" && t.status === "active" && T(t.from) < T(x.from) && T(x.from) <= now() ? { ...t, status: "superseded" } : t));
          if (kind === "tariff") set((s) => ({ tariffs: patch(s.tariffs) as typeof s.tariffs }));
          else set((s) => ({ splits: patch(s.splits) as typeof s.splits }));
          audit(`approved ${kind} (${approvals.length} of 2)`, kind, id, `${CATEGORY_META[x.category].label}${status === "active" ? " — now in force from effective date; issued bills unaffected" : ""}`);
          return { ok: true };
        },
        rejectChange: (kind, id) => {
          const x = (kind === "tariff" ? get().tariffs : get().splits).find((t) => t.id === id)!;
          if (kind === "tariff") set((s) => ({ tariffs: s.tariffs.map((t) => (t.id === id ? { ...t, status: "rejected" } : t)) }));
          else set((s) => ({ splits: s.splits.map((t) => (t.id === id ? { ...t, status: "rejected" } : t)) }));
          audit(`rejected ${kind}`, kind, id, CATEGORY_META[x.category].label);
          return { ok: true };
        },
        updateSettings: (patch, text) => {
          const before = JSON.stringify(Object.fromEntries(Object.keys(patch).map((k) => [k, get().settings[k as keyof Settings]])));
          set((s) => ({ settings: { ...s.settings, ...patch, history: [{ at: stamp(), by: get().userId!, text }, ...s.settings.history] } }));
          audit("changed configuration", "settings", "settings", text, before, JSON.stringify(patch));
        },

        /* ── Pickups ── */
        decideDispute: (id, upheld, decision) => {
          if (!decision.trim()) return err("Record the decision.");
          set((s) => ({ disputes: s.disputes.map((d) => (d.id === id ? { ...d, status: upheld ? "upheld" : "rejected", decision, decidedBy: get().userId!, decidedAt: stamp() } : d)) }));
          audit(upheld ? "upheld pickup dispute" : "rejected pickup dispute", "dispute", id, decision);
          return { ok: true };
        },

        /* ── Complaints ── */
        logComplaint: (c) => {
          const id = uid("c");
          const at = now();
          const sla = get().settings.sla[c.type];
          const ward = get().wards.find((w) => w.id === c.wardId)!;
          const prem = c.premisesId ? get().premises.find((p) => p.id === c.premisesId) : undefined;
          const alloc = activeAlloc(c.wardId, "residential");
          const cmp: Complaint = {
            id, ref: `CMP-${stamp().slice(2, 7).replace("-", "")}-${String(get().complaints.length + 1).padStart(5, "0")}`, type: c.type, channel: c.channel, wardId: c.wardId, premisesId: c.premisesId,
            xy: prem?.xy ?? pointInWard(c.wardId, rng), text: c.text, at: stamp(), dept: COMPLAINT_META[c.type].dept, status: "new", dueAt: formatISO(new Date(at + sla * 3600_000)),
            pspId: c.type === "missed_pickup" || c.type === "psp_conduct" ? alloc?.pspId : undefined, anonymous: c.anonymous,
            history: [{ at: stamp(), by: get().userId ?? "resident", text: `Logged via ${c.channel.replace("_", " ")}; auto-routed to ${COMPLAINT_META[c.type].dept} (${ward.name})` }],
          };
          set((s) => ({ complaints: [...s.complaints, cmp], feed: [{ id: uid("f"), at: stamp(), kind: "complaint" as const, text: `New complaint ${cmp.ref}: ${COMPLAINT_META[c.type].label} · ${ward.name}`, wardId: c.wardId }, ...s.feed] }));
          audit("logged complaint", "complaint", id, `${cmp.ref} · ${COMPLAINT_META[c.type].label}`);
          return id;
        },
        assignComplaint: (id, ownerId) => {
          const o = get().staff.find((s) => s.id === ownerId);
          set((s) => ({ complaints: s.complaints.map((c) => (c.id === id ? { ...c, ownerId, eta: undefined, status: c.status === "new" ? "assigned" : c.status, history: [...c.history, { at: stamp(), by: get().userId!, text: `Assigned to ${o?.name}` }] } : c)) }));
          audit("assigned complaint", "complaint", id, o?.name);
        },
        setComplaintStatus: (id, status, note) => {
          set((s) => ({
            complaints: s.complaints.map((c) =>
              c.id === id ? { ...c, status, eta: undefined, resolvedAt: status === "resolved" ? stamp() : c.resolvedAt, closedConfirmed: status === "closed" ? true : c.closedConfirmed, history: [...c.history, { at: stamp(), by: get().userId!, text: note || `Status → ${status}` }] } : c,
            ),
          }));
          audit(`complaint → ${status}`, "complaint", id, note);
        },

        /* ── Dump-site gate ── */
        logGate: (siteId, plate, weightT, load, gatekeeper) => {
          const v = get().vehicles.find((x) => x.plate.replace(/\s/g, "").toUpperCase() === plate.replace(/\s/g, "").toUpperCase() || x.tag === plate.toUpperCase());
          const site = get().sites.find((s) => s.id === siteId)!;
          const id = uid("g");
          set((s) => ({
            gateLogs: [...s.gateLogs, { id, siteId, vehicleId: v?.id, plate: v?.plate ?? plate.toUpperCase(), pspId: v?.pspId, at: stamp(), load, weightT: v ? weightT : 0, gatekeeper: gatekeeper ?? site.gatekeepers[0], refused: v ? undefined : "Vehicle not in registry — refused and referred to Operations" }],
            feed: [{ id: uid("f"), at: stamp(), kind: "gate" as const, text: `${site.name.split(",")[0]}: ${v ? `${v.plate} in · ${weightT}t` : `${plate.toUpperCase()} refused (unregistered)`}` }, ...s.feed],
          }));
          audit(v ? "logged gate entry" : "refused unregistered vehicle", "gate", id, `${site.name} · ${plate.toUpperCase()}`);
          return v ? { ok: true, id } : err(`${plate.toUpperCase()} is not in the vehicle registry. Entry refused and referred to Operations (FR-101).`);
        },

        /* ── Enforcement ── */
        captureCase: (c) => {
          const off = OFFENCES.find((o) => o.id === c.offenceId)!;
          const id = uid("e");
          const prem = c.premisesId ? get().premises.find((p) => p.id === c.premisesId) : undefined;
          set((s) => ({
            cases: [...s.cases, {
              id, no: `ENF/${stamp().slice(0, 4)}/${String(s.cases.length + 1).padStart(4, "0")}`, offence: off.label, wardId: c.wardId, xy: prem?.xy ?? pointInWard(c.wardId, rng), at: stamp(), officerId: get().userId!,
              offender: c.offender || prem ? { unknown: false, name: c.offender || prem?.name, premisesId: prem?.id } : { unknown: true }, evidence: c.evidence, witnesses: c.witnesses, status: "reported", fine: off.fine,
              history: [{ at: stamp(), by: get().userId!, text: `Incident captured with GPS and ${c.evidence} photo(s)` }],
            }],
          }));
          notify("ENFORCEMENT_SUPERVISOR", `New incident ${off.label} needs verification`, "info", `/enforcement?id=${id}`);
          audit("captured incident", "case", id, off.label);
          return id;
        },
        caseStep: (id, note) => {
          const c = get().cases.find((x) => x.id === id)!;
          const role = me()?.role;
          const next = { reported: "verified", verified: "notice_issued", notice_issued: "under_review", under_review: null, resolved: null }[c.status] as typeof c.status | null;
          if (!next) return err("Record a final outcome to close this case.");
          if ((next === "verified" || next === "notice_issued") && role !== "ENFORCEMENT_SUPERVISOR") return err("A supervisor must verify incidents and approve notices.");
          if (c.officerId === get().userId && next === "notice_issued") return err("Segregation of duties: the capturing officer cannot approve the notice.");
          set((s) => ({
            cases: s.cases.map((x) => (x.id === id ? { ...x, status: next, plan: undefined, ...(next === "notice_issued" ? { noticeNo: `NTC-${x.no.split("/").pop()}`, noticeAt: stamp() } : {}), history: [...x.history, { at: stamp(), by: get().userId!, text: note || { verified: "Incident verified", notice_issued: `Notice approved and served; fine ₦${(x.fine / 100).toLocaleString()} payable online`, under_review: "Moved to review" }[next as "verified"] }] } : x)),
          }));
          audit(`case → ${next}`, "case", id, c.no);
          return { ok: true };
        },
        caseOutcome: (id, outcome, note) => {
          const c = get().cases.find((x) => x.id === id)!;
          if (me()?.role !== "ENFORCEMENT_SUPERVISOR") return err("Only a supervisor can record the final outcome and close a case.");
          set((s) => ({
            cases: s.cases.map((x) =>
              x.id === id ? {
                ...x, status: "resolved", outcome, outcomeAt: stamp(), plan: undefined,
                ...(outcome === "paid" ? { finePaidAt: stamp() } : {}),
                ...(outcome === "community_service" ? { communityService: { hours: 16, signedOffBy: get().userId! } } : {}),
                ...(outcome === "court" ? { court: { court: "Magistrate Court, Isabo", date: formatISO(addDays(new Date(now()), 21)), result: "Pending hearing" } } : {}),
                history: [...x.history, { at: stamp(), by: get().userId!, text: note || `Closed: ${outcome}` }],
              } : x,
            ),
          }));
          audit(`closed case: ${outcome}`, "case", id, `${c.no} · ${note}`);
          return { ok: true };
        },

        /* ── Industry compliance ── */
        designateVendor: (industryId, vendorId, on) => {
          set((s) => ({ industries: s.industries.map((i) => (i.id === industryId ? { ...i, vendorIds: on ? [...new Set([...i.vendorIds, vendorId])] : i.vendorIds.filter((v) => v !== vendorId) } : i)) }));
          audit(on ? "designated vendor" : "removed designated vendor", "industry", industryId, get().vendors.find((v) => v.id === vendorId)?.name);
        },
        confirmManifest: (id) => {
          set((s) => ({ manifests: s.manifests.map((m) => (m.id === id ? { ...m, vendorConfirmed: true } : m)) }));
          audit("vendor confirmed manifest (locked)", "manifest", id);
        },
        logOutreach: (o) => {
          set((s) => ({ outreach: [{ id: uid("o"), ...o, date: stamp(), officerId: get().userId! }, ...s.outreach] }));
          audit("logged outreach visit", "outreach", o.wardId, `${o.audience} · ${o.reached} reached`);
        },
        upsertStaff: (st) => {
          const exists = get().staff.some((x) => x.id === st.id);
          set((s) => ({ staff: exists ? s.staff.map((x) => (x.id === st.id ? st : x)) : [...s.staff, st] }));
          audit(exists ? "updated staff" : "created staff", "staff", st.id, `${st.name} · ${st.role}`);
        },

        /* ── Partner portal (FR-003) ── */
        loginPartner: (accountId) => {
          const a = get().accounts.find((x) => x.id === accountId);
          if (!a || a.status !== "active") return;
          set({ partnerId: accountId, userId: null });
          audit("partner signed in", "session", accountId, `${a.name} · ${a.kind}`);
        },
        register: (r) => {
          const s = get();
          const email = r.email.trim().toLowerCase();
          if (!r.org.trim() || !r.contact.trim() || !email || !r.phone.trim() || !r.address.trim()) return err("Fill in every required field.");
          if (s.accounts.some((a) => a.email.toLowerCase() === email && a.status === "active")) return err("An account already uses that email. Sign in instead.");
          const at = stamp();
          const accId = uid("ac");
          const account = (orgId: string): Account => ({ id: accId, kind: r.kind === "parent" ? "parent" : r.kind, orgId, name: r.contact.trim(), email, phone: r.phone.trim(), role: "admin", status: "active", addedAt: at });
          if (r.kind === "psp") {
            const missing = MANDATORY_DOCS.filter((d) => !r.docs?.includes(d));
            if (missing.length) return err(`Missing mandatory documents: ${missing.map((m) => PSP_DOCS.find((d) => d.type === m)?.label).join(", ")} (FR-010).`);
            if (!r.cac?.trim() || !r.lgaBase) return err("CAC number and base LGA are required.");
            const id = `psp${String(s.psps.length + 1).padStart(2, "0")}`;
            set((st) => ({
              psps: [...st.psps, {
                id, code: `PSP-${String(st.psps.length + 1).padStart(3, "0")}`, name: r.org.trim(), cac: r.cac!.trim(), tin: r.tin?.trim() || "—", contact: r.contact.trim(), phone: r.phone.trim(), email, address: r.address.trim(), lgaBase: r.lgaBase!,
                categories: r.categories?.length ? r.categories : ["residential"], licence: { no: "—", status: "pending", issuedAt: at, expiresAt: formatISO(addDays(new Date(now()), 365)), fee: 25000000 },
                bank: { name: r.bankName || "—", account: r.account || "—", subaccount: "" }, capacity: 800, receiptSeries: { prefix: `R${st.psps.length + 1}`, from: 1, to: 5000, next: 1 },
                docs: PSP_DOCS.filter((d) => r.docs!.includes(d.type)).map((d) => ({ type: d.type, label: d.label, uploadedAt: at, status: "pending" as const })), joinedAt: at,
                application: { kind: "new", submittedAt: at, submittedBy: r.contact.trim(), checklist: Object.fromEntries(PSP_CHECKLIST.map((c) => [c, false])) },
              }],
              accounts: [...st.accounts, account(id)],
            }));
            notify("OPS_OFFICER", `New PSP application: ${r.org.trim()} — documents uploaded, verification needed`, "info", `/psps?tab=applications`);
            audit("submitted PSP application (self-service)", "psp", id, r.org.trim());
          } else if (r.kind === "vendor") {
            const missing = ["cac", "tax"].filter((d) => !r.docs?.includes(d));
            if (missing.length) return err(`Missing mandatory documents: ${missing.map((m) => PSP_DOCS.find((d) => d.type === m)?.label).join(", ")}.`);
            const id = `vn${s.vendors.length + 1}`;
            set((st) => ({
              vendors: [...st.vendors, { id, code: `VND-${String(st.vendors.length + 1).padStart(3, "0")}`, name: r.org.trim(), materials: r.materials?.length ? r.materials : ["PET"], phone: r.phone.trim(), email, address: r.address.trim(),
                licence: { no: "—", status: "pending", expiresAt: formatISO(addDays(new Date(now()), 365)) }, licenceFee: 15000000,
                docs: PSP_DOCS.filter((d) => r.docs!.includes(d.type)).map((d) => ({ type: d.type, label: d.label, uploadedAt: at, status: "pending" as const })), application: { kind: "new", submittedAt: at } }],
              accounts: [...st.accounts, account(id)],
            }));
            notify("COMMERCIAL_OFFICER", `New waste-vendor application: ${r.org.trim()}`, "info", `/industry?tab=vendors`);
            audit("submitted vendor application (self-service)", "vendor", id, r.org.trim());
          } else if (r.kind === "industry") {
            if (!r.wardId) return err("Choose the ward where the factory is located.");
            const id = `in${s.industries.length + 1}`;
            set((st) => ({
              industries: [...st.industries, { id, name: r.org.trim(), sector: r.sector || "Other", wardId: r.wardId!, premisesId: "", pspId: "", vendorIds: [], monthlyRecyclableKg: r.monthlyKg ?? 0, contact: r.contact.trim(), email, phone: r.phone.trim(), address: r.address.trim(), status: "pending", appliedAt: at }],
              accounts: [...st.accounts, account(id)],
            }));
            notify("COMMERCIAL_OFFICER", `Industry enlistment request: ${r.org.trim()} (${s.wards.find((w) => w.id === r.wardId)?.name})`, "info", `/industry?tab=requests`);
            audit("requested industry enlistment (self-service)", "industry", id, r.org.trim());
          } else {
            if (!r.wardId || !r.parentType) return err("Choose the entity type and its ward.");
            const id = `pa${s.parents.length + 1}`;
            set((st) => ({
              parents: [...st.parents, { id, type: r.parentType!, name: r.org.trim(), wardId: r.wardId!, manager: r.contact.trim(), phone: r.phone.trim(), email, bulkPay: !!r.bulkPay, bank: r.bankName, status: "pending", appliedAt: at }],
              accounts: [...st.accounts, account(id)],
            }));
            notify("OPS_OFFICER", `Parent entity registration: ${r.org.trim()} — approve before it can link premises`, "info", `/premises?tab=parents`);
            audit("registered parent entity (self-service)", "parent", id, r.org.trim());
          }
          set({ partnerId: accId, userId: null });
          return { ok: true, id: accId };
        },
        addAccount: (a) => {
          const meA = get().accounts.find((x) => x.id === get().partnerId);
          if (!meA || meA.role !== "admin") return err("Only the company admin can add users (FR-003).");
          if (!a.name.trim() || !a.email.trim()) return err("Name and email are required.");
          if (get().accounts.some((x) => x.email.toLowerCase() === a.email.trim().toLowerCase() && x.status === "active")) return err("That email already has an account.");
          const id = uid("ac");
          set((s) => ({ accounts: [...s.accounts, { id, kind: meA.kind, orgId: meA.orgId, name: a.name.trim(), email: a.email.trim().toLowerCase(), phone: a.phone.trim(), role: a.role, status: "active", addedAt: stamp(), addedBy: meA.id }] }));
          audit("added company user", "account", id, `${a.name} · ${a.role}`);
          return { ok: true, id };
        },
        removeAccount: (id) => {
          const meA = get().accounts.find((x) => x.id === get().partnerId);
          const t = get().accounts.find((x) => x.id === id);
          if (!meA || meA.role !== "admin" || !t || t.orgId !== meA.orgId) return err("Only the company admin can remove users.");
          if (t.id === meA.id) return err("You cannot remove your own admin account.");
          set((s) => ({ accounts: s.accounts.map((x) => (x.id === id ? { ...x, status: "removed" } : x)) }));
          audit("removed company user", "account", id, t.name);
          return { ok: true };
        },
        pspRenew: (pspId) => {
          const p = get().psps.find((x) => x.id === pspId);
          if (!p) return err("Unknown PSP");
          if (p.licence.status === "pending" || p.licence.status === "rejected") return err("The licence has not been issued yet.");
          if (p.remittanceBlocked) return err("Renewal is blocked until overdue field remittances are cleared with Finance.");
          const base = Math.max(now(), T(p.licence.expiresAt));
          const exp = formatISO(addDays(new Date(base), 365));
          set((s) => ({ psps: s.psps.map((x) => (x.id === pspId ? { ...x, licence: { ...x.licence, status: "active", expiresAt: exp, paidAt: stamp() } } : x)) }));
          notify("OPS_OFFICER", `${p.name} paid its licence renewal online — licence extended to ${exp.slice(0, 10)}`, "good", `/psps/${pspId}`);
          audit("paid licence renewal (verified webhook)", "psp", pspId, `${p.name} · ₦${(p.licence.fee / 100).toLocaleString()}`, p.licence.expiresAt.slice(0, 10), exp.slice(0, 10));
          return { ok: true };
        },
        addVehicle: (pspId, v) => {
          const plate = v.plate.trim().toUpperCase();
          if (!plate || !v.chassis.trim()) return err("Plate and chassis number are required.");
          const clash = get().vehicles.find((x) => x.plate.replace(/\s/g, "") === plate.replace(/\s/g, "") || x.chassis === v.chassis.trim());
          if (clash) return err(`That vehicle is already registered to ${get().psps.find((p) => p.id === clash.pspId)?.name} — a vehicle cannot belong to two PSPs (FR-011).`);
          const id = uid("v");
          set((s) => ({ vehicles: [...s.vehicles, { id, pspId, plate, type: v.type, capacityT: v.capacityT, chassis: v.chassis.trim(), driver: v.driver.trim() || "—", inspection: "due", inspectedAt: stamp(), tag: `TAG-${plate.replace(/[^A-Z0-9]/g, "")}` }] }));
          notify("OPS_OFFICER", `${get().psps.find((p) => p.id === pspId)?.name} registered vehicle ${plate} — inspection due`, "info", `/psps?tab=fleet`);
          audit("registered vehicle", "vehicle", id, plate);
          return { ok: true, id };
        },
        publishSchedule: (allocId, days, window) => {
          if (!days.length) return err("Pick at least one pickup day.");
          if (window[1] <= window[0]) return err("The window must end after it starts.");
          const a = get().allocations.find((x) => x.id === allocId);
          if (!a) return err("Unknown allocation");
          set((s) => ({ allocations: s.allocations.map((x) => (x.id === allocId ? { ...x, days: [...days].sort(), window } : x)) }));
          audit("published pickup schedule", "allocation", allocId, `${get().wards.find((w) => w.id === a.wardId)?.name} · ${CATEGORY_META[a.category].label}`, `${a.days.join(",")} ${a.window.join("–")}h`, `${days.join(",")} ${window.join("–")}h`);
          return { ok: true };
        },
        confirmRun: (runId, served, weightKg, reason) => {
          const r = get().runs.find((x) => x.id === runId);
          if (!r || r.status !== "scheduled") return err("This run is no longer open.");
          const h = new Date(now()).getHours() + new Date(now()).getMinutes() / 60;
          const inWindow = h >= r.window[0] && h <= r.window[1];
          if (!inWindow && !reason) return err(`Outside the ${r.window[0]}:00–${r.window[1]}:00 window — choose a reason code (FR-072).`);
          if (served < 0 || served > r.scheduled) return err(`Served must be between 0 and ${r.scheduled}.`);
          const w = Math.max(0, weightKg);
          set((s) => ({
            runs: s.runs.map((x) => (x.id === runId ? { ...x, status: inWindow ? "on_time" : "late", confirmedAt: stamp(), served, weightKg: w, reasonCode: inWindow ? undefined : reason, sep: { recyclable: Math.round(w * 0.16), biodegradable: Math.round(w * 0.44), nonBio: Math.round(w * 0.24), disposable: Math.round(w * 0.16) } } : x)),
            feed: [{ id: uid("f"), at: stamp(), kind: "pickup" as const, text: `${s.psps.find((p) => p.id === r.pspId)?.name} confirmed ${served}/${r.scheduled} premises · ${s.wards.find((x) => x.id === r.wardId)?.name} (driver app)`, wardId: r.wardId }, ...s.feed],
          }));
          audit("confirmed pickup (driver app)", "pickup", runId, `${served}/${r.scheduled} premises · ${w} kg${reason ? ` · ${reason}` : ""}`);
          return { ok: true };
        },
        respondDispute: (id, text) => {
          if (!text.trim()) return err("Add your evidence or explanation.");
          const d = get().disputes.find((x) => x.id === id);
          if (!d || d.status !== "open") return err("This dispute is closed.");
          set((s) => ({ disputes: s.disputes.map((x) => (x.id === id ? { ...x, pspEvidence: { at: stamp(), by: get().partnerId ?? "psp", text: text.trim() } } : x)) }));
          notify("OPS_OFFICER", `PSP submitted evidence on a disputed pickup — ready for decision`, "info", "/pickups?tab=disputes");
          audit("PSP submitted dispute evidence", "dispute", id, text.trim().slice(0, 80));
          return { ok: true };
        },
        vendorRenew: (vendorId) => {
          const v = get().vendors.find((x) => x.id === vendorId);
          if (!v || v.licence.status === "pending" || v.licence.status === "rejected") return err("The vendor licence has not been issued yet.");
          const exp = formatISO(addDays(new Date(Math.max(now(), T(v.licence.expiresAt))), 365));
          set((s) => ({ vendors: s.vendors.map((x) => (x.id === vendorId ? { ...x, licence: { ...x.licence, status: "active", expiresAt: exp } } : x)) }));
          audit("paid vendor licence renewal", "vendor", vendorId, v.name, v.licence.expiresAt.slice(0, 10), exp.slice(0, 10));
          return { ok: true };
        },
        openManifest: (m) => {
          const ind = get().industries.find((i) => i.id === m.industryId);
          const v = get().vendors.find((x) => x.id === m.vendorId);
          if (!ind || !v) return err("Choose the industry and vendor.");
          if (!(m.weightKg > 0)) return err("Enter the weight handed over.");
          const id = uid("m");
          const designated = ind.vendorIds.includes(v.id);
          const no = `MF-${new Date(now()).getFullYear()}-${String(get().manifests.length + 1).padStart(5, "0")}`;
          set((s) => ({ manifests: [...s.manifests, { id, no, industryId: ind.id, vendorId: v.id, material: m.material, weightKg: Math.round(m.weightKg), date: stamp(), industryConfirmed: m.by === "industry", vendorConfirmed: m.by === "vendor", version: 1, flag: designated ? undefined : "non_designated", createdBy: m.by }] }));
          if (!designated) notify("COMMERCIAL_OFFICER", `Compliance flag: ${ind.name} handed recyclables to non-designated vendor ${v.name} (FR-021)`, "warning", "/industry?tab=manifests");
          audit("opened manifest", "manifest", id, `${no} · ${ind.name} → ${v.name} · ${m.weightKg} kg${designated ? "" : " · NON-DESIGNATED"}`);
          return { ok: true, id };
        },
        confirmManifestAs: (id, side) => {
          const m = get().manifests.find((x) => x.id === id);
          if (!m) return err("Unknown manifest");
          if (m.industryConfirmed && m.vendorConfirmed) return err("Manifest is locked — corrections create a new version (FR-022).");
          set((s) => ({ manifests: s.manifests.map((x) => (x.id === id ? { ...x, ...(side === "industry" ? { industryConfirmed: true } : { vendorConfirmed: true }) } : x)) }));
          audit(`${side} confirmed manifest`, "manifest", id, m.no);
          return { ok: true };
        },
        linkPremises: (parentId, pid) => {
          const pa = get().parents.find((x) => x.id === parentId);
          if (!pa || pa.status === "pending") return err("This entity must be approved by OGWAMA before linking premises.");
          const p = get().premises.find((x) => x.pid.toUpperCase() === pid.trim().toUpperCase());
          if (!p) return err(`No premises with property ID ${pid.trim().toUpperCase()}. Ask Sanitation to enumerate it first.`);
          if (p.parentId === parentId) return err(`${p.pid} is already linked.`);
          if (p.parentId) return err(`${p.pid} belongs to ${get().parents.find((x) => x.id === p.parentId)?.name}. A premises has one parent at a time — that link must end first (FR-043).`);
          set((s) => ({ premises: s.premises.map((x) => (x.id === p.id ? { ...x, parentId, parentSince: stamp() } : x)) }));
          audit("linked premises to parent", "premises", p.id, `${p.pid} → ${pa.name}`);
          return { ok: true, id: p.id };
        },
        unlinkPremises: (premisesId) => {
          const p = get().premises.find((x) => x.id === premisesId);
          if (!p?.parentId) return err("Not linked.");
          set((s) => ({ premises: s.premises.map((x) => (x.id === premisesId ? { ...x, parentId: undefined, parentSince: undefined } : x)) }));
          audit("ended parent link", "premises", premisesId, `${p.pid} · since ${p.parentSince?.slice(0, 10) ?? "seed"}`);
          return { ok: true };
        },
        bulkPay: (parentId, amountNaira, premisesIds) => {
          const s = get();
          const pa = s.parents.find((x) => x.id === parentId);
          if (!pa?.bulkPay) return err("Bulk payment is not enabled for this entity.");
          let left = Math.round(amountNaira * 100);
          if (!(left > 0)) return err("Enter the amount transferred.");
          const total = left;
          const ids = new Set(premisesIds);
          const open = s.bills.filter((b) => ids.has(b.premisesId) && b.status !== "paid").sort((a, b) => (a.issuedAt < b.issuedAt ? -1 : 1));
          const bills = [...s.bills];
          const payments = [...s.payments];
          const at = stamp();
          let n = 0;
          for (const bl of open) {
            if (bl.amount > left) continue;
            const pr = s.premises.find((p) => p.id === bl.premisesId)!;
            const sp = s.splits.find((x) => x.id === bl.splitId)!;
            const f = feeLines(bl.amount, s.settings, { waived: !!pr.waiver && s.settings.waivers[pr.waiver] });
            const sh = split(bl.amount, sp.pspPct);
            payments.push({ id: uid("p"), ref: `BULK_${parentId.toUpperCase()}_${uid("").toUpperCase()}`, billId: bl.id, premisesId: pr.id, pspId: bl.pspId, category: pr.category, wardId: pr.wardId, channel: "estate_bulk", at, amount: bl.amount, eCharge: f.eCharge, providerFee: 0, pspShare: sh.pspShare, agencyShare: sh.agencyShare, splitPct: sp.pspPct, status: "verified", webhookHits: 1 });
            bills[bills.findIndex((b) => b.id === bl.id)] = { ...bl, status: "paid", paidAt: at };
            left -= bl.amount;
            n++;
          }
          const fo = s.staff.find((x) => x.role === "FINANCE_OFFICER")?.id ?? "st6";
          set({
            bills, payments,
            recon: left > 0 ? [{ id: uid("x"), date: at, kind: "unallocated_bulk", ref: `${pa.name} bulk transfer`, amount: left, ownerId: fo, dueAt: formatISO(addDays(new Date(now()), 2)), status: "open", note: `${n} bill(s) allocated; remainder needs a decision` }, ...s.recon] : s.recon,
            feed: [{ id: uid("f"), at, kind: "payment", text: `${pa.name} bulk payment ₦${(total / 100).toLocaleString()} → ${n} bills${left > 0 ? `, ₦${(left / 100).toLocaleString()} to review` : ""}`, wardId: pa.wardId, amount: total - left }, ...s.feed],
          });
          if (left > 0) notify("FINANCE_OFFICER", `${pa.name}: ₦${(left / 100).toLocaleString()} of a bulk payment could not be allocated — review queue`, "warning", "/finance?tab=recon");
          audit("estate bulk payment", "parent", parentId, `₦${(total / 100).toLocaleString()} · ${n} bills · unallocated ₦${(left / 100).toLocaleString()}`);
          return { ok: true, id: `${n}|${left}` };
        },
        sendNotice: (parentId, title, text, channels) => {
          if (!title.trim() || !text.trim()) return err("Add a title and message.");
          if (!channels.length) return err("Pick at least one channel.");
          const reach = get().premises.filter((p) => p.parentId === parentId && p.status !== "inactive").length;
          const id = uid("nt");
          const by = get().accounts.find((a) => a.id === get().partnerId)?.name ?? "admin";
          set((s) => ({ notices: [{ id, parentId, at: stamp(), by, title: title.trim(), text: text.trim(), channels, reach }, ...s.notices] }));
          audit("sent resident notice", "parent", parentId, `${title.trim()} · ${reach} premises · ${channels.join("/")}`);
          return { ok: true, id };
        },
        gateCorrect: (logId, weightT, reason) => {
          const g = get().gateLogs.find((x) => x.id === logId);
          if (!g) return err("Unknown entry");
          if (!reason.trim()) return err("A correction needs a reason — the original entry is kept (FR-102).");
          const id = uid("g");
          const gk = get().accounts.find((a) => a.id === get().partnerId)?.name ?? g.gatekeeper;
          set((s) => ({ gateLogs: [...s.gateLogs, { ...g, id, at: stamp(), weightT: weightT - g.weightT, gatekeeper: gk, correctionOf: g.id, refused: undefined }] }));
          audit("gate log correction (linked entry)", "gate", id, `${g.plate}: ${g.weightT}t → ${weightT}t · ${reason}`);
          return { ok: true, id };
        },
        registerScavenger: (siteId, name) => {
          if (!name.trim()) return err("Enter the scavenger's name.");
          const n = get().scavengers.filter((x) => x.siteId === siteId).length + 1;
          const id = uid("sv");
          const idNo = `SCV-${siteId.slice(3, 6).toUpperCase()}-${String(n).padStart(3, "0")}`;
          set((s) => ({ scavengers: [...s.scavengers, { id, name: name.trim(), siteId, idNo, registeredAt: stamp(), lastSeen: stamp() }] }));
          audit("registered scavenger", "scavenger", id, `${idNo} · ${name.trim()}`);
          return { ok: true, id: idNo };
        },
        scavengerSeen: (id) => set((s) => ({ scavengers: s.scavengers.map((x) => (x.id === id ? { ...x, lastSeen: stamp() } : x)) })),

        /* ── Approvals for self-registrations ── */
        decideVendor: (id, approve, reason) => {
          const v = get().vendors.find((x) => x.id === id);
          if (!v || v.licence.status !== "pending") return err("Nothing to decide.");
          if (!approve && !reason.trim()) return err("Give a reason for rejection.");
          const yr = new Date(now()).getFullYear();
          set((s) => ({
            vendors: s.vendors.map((x) => (x.id === id ? {
              ...x,
              licence: approve ? { no: `OGWAMA/VND/${yr}/${x.code.slice(4)}`, status: "active", expiresAt: formatISO(addDays(new Date(now()), 365)) } : { ...x.licence, status: "rejected" },
              docs: x.docs?.map((d) => ({ ...d, status: approve ? "verified" as const : d.status })),
              application: { ...(x.application ?? { kind: "new", submittedAt: stamp() }), decision: approve ? "approved" : "rejected", decidedBy: get().userId!, decidedAt: stamp(), reason },
            } : x)),
          }));
          audit(approve ? "approved vendor licence" : "rejected vendor application", "vendor", id, `${v.name}${reason ? ` · ${reason}` : ""}`, "pending", approve ? "active" : "rejected");
          return { ok: true };
        },
        decideIndustry: (id, approve, o) => {
          const ind = get().industries.find((x) => x.id === id);
          if (!ind || ind.status !== "pending") return err("Nothing to decide.");
          if (!approve) {
            if (!o.reason?.trim()) return err("Give a reason for rejection.");
            set((s) => ({ industries: s.industries.map((x) => (x.id === id ? { ...x, status: "rejected", decidedBy: get().userId!, reason: o.reason } : x)) }));
            audit("rejected industry enlistment", "industry", id, `${ind.name} · ${o.reason}`);
            return { ok: true };
          }
          const psp = o.pspId || activeAlloc(ind.wardId, "industrial")?.pspId;
          if (!psp) return err("No PSP holds industrial service in that ward — choose one (Commercial allocates PSPs to industries).");
          const prem = makeIndustrialPremises(ind.wardId, ind.name, ind.address ?? "", ind.phone ?? "", ind.contact, ind.email);
          set((s) => ({
            premises: [...s.premises, prem],
            industries: s.industries.map((x) => (x.id === id ? { ...x, status: "active", premisesId: prem.id, pspId: psp, vendorIds: o.vendorIds ?? [], decidedBy: get().userId! } : x)),
          }));
          audit("approved industry enlistment", "industry", id, `${ind.name} · ${prem.pid} · PSP ${get().psps.find((p) => p.id === psp)?.name}`);
          return { ok: true, id: prem.id };
        },
        enlistIndustry: (i) => {
          if (!i.name.trim() || !i.wardId || !i.contact.trim()) return err("Name, ward and contact are required.");
          if (!i.pspId) return err("Allocate a PSP for industrial service.");
          const prem = makeIndustrialPremises(i.wardId, i.name.trim(), i.address, i.phone, i.contact, i.email);
          const id = `in${get().industries.length + 1}`;
          set((s) => ({
            premises: [...s.premises, prem],
            industries: [...s.industries, { id, name: i.name.trim(), sector: i.sector, wardId: i.wardId, premisesId: prem.id, pspId: i.pspId, vendorIds: i.vendorIds, monthlyRecyclableKg: i.monthlyRecyclableKg, contact: i.contact.trim(), email: i.email, phone: i.phone, address: i.address, status: "active", decidedBy: get().userId! }],
            accounts: i.email ? [...s.accounts, { id: uid("ac"), kind: "industry", orgId: id, name: i.contact.trim(), email: i.email.toLowerCase(), phone: i.phone, role: "admin", status: "active", addedAt: stamp(), addedBy: get().userId! }] : s.accounts,
          }));
          audit("enlisted industry", "industry", id, `${i.name} · ${prem.pid}`);
          return { ok: true, id };
        },
        decideParent: (id, approve, reason) => {
          const pa = get().parents.find((x) => x.id === id);
          if (!pa || pa.status !== "pending") return err("Nothing to decide.");
          if (!approve && !reason.trim()) return err("Give a reason for rejection.");
          set((s) => ({ parents: s.parents.map((x) => (x.id === id ? { ...x, status: approve ? "active" : "rejected", decidedBy: get().userId!, reason } : x)) }));
          audit(approve ? "approved parent entity" : "rejected parent entity", "parent", id, pa.name);
          return { ok: true };
        },

        /* ── Resident QR page (simulation of M08) ── */
        residentPay: (premisesId, channel) => {
          const s = get();
          const pr = s.premises.find((p) => p.id === premisesId)!;
          const open = s.bills.filter((b) => b.premisesId === premisesId && b.status !== "paid");
          if (!open.length) return err("Nothing to pay.");
          const at = stamp();
          const bills = [...s.bills];
          const payments = [...s.payments];
          for (const bl of open) {
            const sp = s.splits.find((x) => x.id === bl.splitId)!;
            const f = feeLines(bl.amount, s.settings, { waived: !!pr.waiver && s.settings.waivers[pr.waiver] });
            const sh = split(bl.amount, sp.pspPct);
            payments.push({ id: uid("p"), ref: `PSK_${uid("").toUpperCase()}${Math.floor(rng() * 1e6).toString(36).toUpperCase()}`, billId: bl.id, premisesId, pspId: bl.pspId, category: pr.category, wardId: pr.wardId, channel, at, amount: bl.amount, eCharge: f.eCharge, providerFee: f.providerFee, pspShare: sh.pspShare, agencyShare: sh.agencyShare, splitPct: sp.pspPct, status: "verified", webhookHits: 1 });
            bills[bills.findIndex((b) => b.id === bl.id)] = { ...bl, status: "paid", paidAt: at };
          }
          const total = open.reduce((a, b) => a + b.amount, 0);
          set({ bills, payments, feed: [{ id: uid("f"), at, kind: "payment", text: `${pr.pid} paid ₦${(total / 100).toLocaleString()} on QR page via ${channel}`, wardId: pr.wardId, amount: total }, ...s.feed] });
          audit("resident payment (verified webhook)", "premises", premisesId, `${open.length} bill(s) · ₦${(total / 100).toLocaleString()}`);
          return { ok: true };
        },
        residentConfirm: (runId, premisesId, ok, reason) => {
          const r = get().runs.find((x) => x.id === runId);
          if (!r) return;
          set((s) => ({
            runs: s.runs.map((x) => (x.id === runId ? { ...x, residentConfirmed: x.residentConfirmed + (ok ? 1 : 0), disputed: x.disputed + (ok ? 0 : 1) } : x)),
            disputes: ok ? s.disputes : [{ id: uid("d"), runId, premisesId, wardId: r.wardId, pspId: r.pspId, raisedAt: stamp(), reason: reason || "Pickup did not happen", status: "open" }, ...s.disputes],
          }));
          if (!ok) notify("OPS_OFFICER", `Resident disputed a confirmed pickup in ${get().wards.find((w) => w.id === r.wardId)?.name}`, "warning", "/pickups?tab=disputes");
          audit(ok ? "resident confirmed pickup" : "resident disputed pickup", "pickup", runId, premisesId);
        },
      };
    },
    {
      name: "ogwama-world-v1",
      version: 3,
      // v2 added premises owners, v3 partner accounts: backfill saved worlds deterministically instead of re-seeding
      migrate: (persisted, from) => {
        const s = persisted as Persisted;
        if (!s?.premises) return s;
        if (from < 2) s.premises = s.premises.map((p) => (p.owner ? p : { ...p, owner: ownerFor(p) }));
        if (from < 3) {
          s.partnerId = null;
          s.accounts = [];
          s.notices = [];
          seedPortal(s, Date.parse(s.clock));
        }
        return s;
      },
      storage,
      skipHydration: true,
      partialize: (s) => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(s)) if (typeof v !== "function") out[k] = v;
        return out as unknown as Persisted;
      },
    },
  ),
);

/* ── Hooks ─────────────────────────────────────────────────────────── */
export const useMe = () => {
  const id = useStore((s) => s.userId);
  const staff = useStore((s) => s.staff);
  return useMemo(() => staff.find((s) => s.id === id) ?? null, [staff, id]);
};
/** Signed-in partner account plus its organisation (PSP, vendor, parent entity, industry or dump site). */
export const usePartner = () => {
  const id = useStore((s) => s.partnerId);
  const accounts = useStore((s) => s.accounts);
  const psps = useStore((s) => s.psps);
  const vendors = useStore((s) => s.vendors);
  const parents = useStore((s) => s.parents);
  const industries = useStore((s) => s.industries);
  const sites = useStore((s) => s.sites);
  return useMemo(() => {
    const acc = accounts.find((a) => a.id === id && a.status === "active");
    if (!acc) return null;
    const list = { psp: psps, vendor: vendors, parent: parents, industry: industries, site: sites }[acc.kind] as { id: string; name: string }[];
    const org = list.find((o) => o.id === acc.orgId);
    return org ? { acc, org } : null;
  }, [id, accounts, psps, vendors, parents, industries, sites]);
};
export const useNow = () => {
  const c = useStore((s) => s.clock);
  return useMemo(() => new Date(c), [c]);
};
export const useStaffMap = () => {
  const staff = useStore((s) => s.staff);
  return useMemo(() => Object.fromEntries(staff.map((s) => [s.id, s])), [staff]);
};
export const usePspMap = () => {
  const psps = useStore((s) => s.psps);
  return useMemo(() => Object.fromEntries(psps.map((p) => [p.id, p])), [psps]);
};
export const useWardMap = () => {
  const wards = useStore((s) => s.wards);
  return useMemo(() => Object.fromEntries(wards.map((w) => [w.id, w])), [wards]);
};
export const useLgaMap = () => {
  const lgas = useStore((s) => s.lgas);
  return useMemo(() => Object.fromEntries(lgas.map((l) => [l.id, l])), [lgas]);
};

/** Derived licence state (FR-013): reminders window, grace after expiry, then suspended. */
export function licenceState(p: { licence: { status: string; expiresAt: string } }, at: number, s: Settings) {
  if (p.licence.status === "pending" || p.licence.status === "rejected" || p.licence.status === "suspended") return p.licence.status as "pending" | "rejected" | "suspended";
  const left = (T(p.licence.expiresAt) - at) / 86_400_000;
  if (left < -(s.licenceGraceDays ?? 30)) return "suspended";
  if (left < 0) return "grace";
  if (left <= 60) return "expiring";
  return "active";
}
export const roleNotified = (n: Notification, role: Role | undefined) => n.to === "ALL" || n.to === role || (role === "EXECUTIVE" && n.tone === "critical");

// prototype: expose the store for scripted demos / testing
if (typeof window !== "undefined") (window as unknown as { __ogwama: typeof useStore }).__ogwama = useStore;
