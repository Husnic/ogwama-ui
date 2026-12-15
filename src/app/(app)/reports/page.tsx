"use client";

import { Download, FileText, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { Forbidden } from "@/components/guard";
import { Brand } from "@/components/brand";
import { Button, Card, PageHeader } from "@/components/ui";
import { PeriodPicker } from "@/components/widgets";
import { CATEGORY_META, CHANNEL_META, COMPLAINT_META, OUTCOME_META } from "@/lib/catalog";
import { downloadCsv } from "@/lib/csv";
import { cx, fdate, kCompact, nairaK, num, pct, tonnes } from "@/lib/format";
import { useData, usePeriod } from "@/lib/hooks";
import { ts, type PeriodKind } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { gapAlerts, kpis, pspStats, wardStats } from "@/lib/selectors";
import { useMe } from "@/lib/store";
import type { Category, ComplaintType } from "@/lib/types";

type Tbl = { title: string; header: string[]; rows: (string | number)[][] };
type Doc = { summary: [string, string][]; tables: Tbl[] };
const REPORTS: { id: string; title: string; audience: string; freq: string; kind: PeriodKind }[] = [
  { id: "exec", title: "Executive monthly report", audience: "Director-General, directors", freq: "Monthly · scheduled PDF (FR-154)", kind: "month" },
  { id: "coverage", title: "Coverage & allocation report", audience: "Operations", freq: "Weekly", kind: "week" },
  { id: "collections", title: "Collections & settlement report", audience: "Finance", freq: "Daily, monthly", kind: "month" },
  { id: "scorecard", title: "PSP scorecard", audience: "Operations, PSPs", freq: "Quarterly", kind: "quarter" },
  { id: "tonnage", title: "Tonnage reconciliation", audience: "Operations, Planning", freq: "Weekly", kind: "week" },
  { id: "complaints", title: "Complaints & SLA report", audience: "Sanitation, Operations", freq: "Weekly", kind: "week" },
  { id: "enforcement", title: "Enforcement report", audience: "Enforcement, legal", freq: "Monthly", kind: "month" },
  { id: "industry", title: "Industry compliance report", audience: "Commercial", freq: "Monthly", kind: "month" },
  { id: "planning", title: "Planning & trend summary (incl. e-service charge)", audience: "Planning, Research & Statistics", freq: "Monthly, quarterly", kind: "month" },
];

export default function ReportsPage() {
  const me = useMe()!;
  const d = useData();
  const [sel, setSel] = useState(REPORTS[0].id);
  const r = REPORTS.find((x) => x.id === sel)!;
  const { kind, setKind, offset, setOffset, period } = usePeriod(r.kind);
  const doc = useMemo<Doc>(() => build(sel, d, period), [sel, d, period]);
  if (!can(me, "reports.view")) return <Forbidden what="reports" />;

  return (
    <div className="rise">
      <div className="no-print">
        <PageHeader eyebrow="M15 · Reporting & oversight" title="Reports" sub="Every report assembles from the logged records; export to CSV for Planning, Research & Statistics (FR-152) or print to PDF." right={<PeriodPicker kind={kind} setKind={setKind} offset={offset} setOffset={setOffset} label={period.label} />} />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="no-print space-y-2 xl:col-span-3">
          {REPORTS.map((x) => (
            <button key={x.id} onClick={() => (setSel(x.id), setKind(x.kind))} className={cx("w-full rounded-2xl border p-3.5 text-left transition-all", sel === x.id ? "border-brand bg-brand-tint ring-2 ring-brand/10" : "border-line bg-surface hover:border-brand/40")}>
              <div className="flex items-start gap-2.5"><FileText className={cx("mt-0.5 size-4 shrink-0", sel === x.id ? "text-brand-ink" : "text-ink-3")} /><div><div className="text-[13px] font-bold">{x.title}</div><div className="text-[11.5px] text-ink-3">{x.audience} · {x.freq}</div></div></div>
            </button>
          ))}
        </div>
        <Card className="print-area p-8 xl:col-span-9">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div>
              <Brand />
              <h2 className="mt-4 text-[24px] font-bold tracking-tight">{r.title}</h2>
              <p className="text-[13px] text-ink-2">{period.label} · generated {fdate(d.clock, "d MMM yyyy, HH:mm")} · {r.audience}</p>
            </div>
            <div className="no-print flex gap-2">
              {can(me, "reports.export") && <Button onClick={() => doc.tables.forEach((t) => downloadCsv(`${sel}-${period.key}-${t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`, t.header, t.rows))}><Download className="size-4" /> CSV</Button>}
              <Button variant="primary" onClick={() => window.print()}><Printer className="size-4" /> Print / PDF</Button>
            </div>
          </div>
          <div className="logo-stripe mt-0 h-1 rounded-b" />
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {doc.summary.map(([k, v]) => (
              <div key={k} className="avoid-break rounded-2xl bg-surface-2 p-3.5">
                <div className="text-[11.5px] text-ink-3">{k}</div>
                <div className="text-[20px] font-bold tnum">{v}</div>
              </div>
            ))}
          </div>
          {doc.tables.map((t) => (
            <div key={t.title} className="avoid-break mt-7">
              <h3 className="mb-2 text-[14px] font-bold">{t.title}</h3>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-[12.5px]">
                  <thead><tr>{t.header.map((h, i) => <th key={h} className={cx("border-b border-line bg-surface-2 px-3 py-2 text-left font-semibold text-ink-3", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
                  <tbody>{t.rows.map((row, ri) => <tr key={ri}>{row.map((c, i) => <td key={i} className={cx("border-b border-line px-3 py-1.5", i > 0 && "text-right tnum")}>{c}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="mt-8 text-[11px] text-ink-3">Source: OGWAMA Insider records. Bills by issue date, payments by verified webhook, pickups by run date, tonnage from gate logs. Prototype — simulated data.</p>
        </Card>
      </div>
    </div>
  );
}

function build(id: string, d: ReturnType<typeof useData>, period: { from: Date; to: Date }): Doc {
  const k = kpis(d, period);
  const ws = wardStats(d, period);
  const ps = pspStats(d, period);
  const lga = Object.fromEntries(d.lgas.map((l) => [l.id, l.name]));
  const psp = Object.fromEntries(d.psps.map((p) => [p.id, p.name]));
  const inP = (s?: string) => !!s && ts(s) >= period.from.getTime() && ts(s) <= period.to.getTime();
  const byLga = () => {
    const m: Record<string, { prem: number; bills: number; paid: number; col: number; comp: number; runs: number; on: number }> = {};
    for (const w of d.wards) {
      const s = ws[w.id];
      const x = (m[w.lgaId] ??= { prem: 0, bills: 0, paid: 0, col: 0, comp: 0, runs: 0, on: 0 });
      x.prem += s.premises; x.bills += s.bills; x.paid += s.paidBills; x.col += s.collected; x.comp += s.complaints; x.runs += s.runs; x.on += s.onTime;
    }
    return Object.entries(m).sort((a, b) => b[1].col - a[1].col);
  };
  const pspRows = Object.values(ps).filter((s) => s.runs || s.collected).sort((a, b) => b.score - a.score);
  switch (id) {
    case "exec":
      return {
        summary: [["Collected", kCompact(k.collected)], ["Bills paid", pct(k.paidPct)], ["On-time pickups", pct(k.onTimePct)], ["Open complaints", num(k.openComplaints)], ["Coverage", pct(k.coveredWards / Math.max(1, k.wards))], ["Tonnage (gate)", tonnes(k.gateT)], ["Enforcement cases", num(k.cases)], ["Arrears", kCompact(k.arrears)]],
        tables: [
          { title: "Performance by LGA", header: ["LGA", "Premises", "Bills", "Paid %", "Collected (₦)", "Complaints", "On-time %"], rows: byLga().map(([l, x]) => [lga[l], x.prem, x.bills, pct(x.bills ? x.paid / x.bills : 0), num(x.col / 100), x.comp, x.runs ? pct(x.on / x.runs) : "—"]) },
          { title: "Top PSPs by scorecard", header: ["PSP", "Score", "On-time", "Complaints/100", "Collected (₦)"], rows: pspRows.slice(0, 10).map((s) => [psp[s.pspId], s.score, pct(s.onTimePct), s.complaintRate.toFixed(1), num(s.collected / 100)]) },
        ],
      };
    case "coverage": {
      const g = gapAlerts(d, period);
      return {
        summary: [["Wards", num(k.wards)], ["Live wards", num(k.liveWards)], ["Fully covered", num(k.coveredWards)], ["Wards with gaps", num(k.gapWards)]],
        tables: [
          { title: "Coverage gaps (FR-033)", header: ["Ward", "LGA", "Missing categories", "Premises"], rows: g.wards.map((x) => { const w = d.wards.find((y) => y.id === x.wardId)!; return [w.name, lga[w.lgaId], x.gaps.map((c) => CATEGORY_META[c].label).join(", "), x.premises]; }) },
          { title: "PSP capacity", header: ["PSP", "Wards", "Premises", "Capacity", "Use"], rows: d.psps.filter((p) => ps[p.id].wards).map((p) => [p.name, ps[p.id].wards, ps[p.id].premises, p.capacity, pct(ps[p.id].capacityUse)]) },
        ],
      };
    }
    case "collections":
      return {
        summary: [["Collected", kCompact(k.collected)], ["Agency share", kCompact(k.agencyShare)], ["PSP share", kCompact(k.pspShare)], ["E-service charge", kCompact(k.eCharge)], ["Settled to PSPs", kCompact(k.settled)], ["Awaiting next run", kCompact(k.unsettled)], ["Digital share", pct(k.digitalShare)], ["Open recon. exceptions", num(d.recon.filter((r) => r.status === "open").length)]],
        tables: [
          { title: "By channel", header: ["Channel", "Collected (₦)", "Share"], rows: Object.entries(k.byChannel).map(([c, v]) => [CHANNEL_META[c as keyof typeof CHANNEL_META].label, num(v / 100), pct(v / Math.max(1, k.collected))]) },
          { title: "By category with split", header: ["Category", "Collected (₦)"], rows: (Object.keys(k.byCategory) as Category[]).map((c) => [CATEGORY_META[c].label, num(k.byCategory[c] / 100)]) },
          { title: "By PSP", header: ["PSP", "Collected (₦)", "PSP share (₦)", "Settled (₦)", "Pending (₦)"], rows: pspRows.map((s) => [psp[s.pspId], num(s.collected / 100), num(s.pspShare / 100), num(s.settled / 100), num(s.pending / 100)]) },
        ],
      };
    case "scorecard":
      return {
        summary: [["PSPs scored", num(pspRows.length)], ["Average score", (pspRows.reduce((a, s) => a + s.score, 0) / Math.max(1, pspRows.length)).toFixed(0)], ["Average on-time", pct(k.onTimePct)], ["Below 70", num(pspRows.filter((s) => s.score < 70).length)]],
        tables: [{ title: "Scorecards (FR-140/141)", header: ["PSP", "Score", "On-time", "Confirm rate", "Complaints/100", "Disputes/100 runs", "Tonnage recon.", "Settlement acc."], rows: pspRows.map((s) => [psp[s.pspId], s.score, pct(s.onTimePct), pct(s.confirmRate), s.complaintRate.toFixed(1), s.disputeRate.toFixed(1), pct(s.reconScore), pct(s.settlementAccuracy)]) }],
      };
    case "tonnage":
      return {
        summary: [["Pickups (t)", tonnes(k.pickupT)], ["Delivered at gate", tonnes(k.gateT)], ["Variance", pct(k.variance, 1)], ["PSPs above threshold", num(pspRows.filter((s) => s.variance > d.settings.varianceThreshold).length)]],
        tables: [
          { title: "By PSP", header: ["PSP", "Pickups (t)", "Gate (t)", "Variance", "Review"], rows: pspRows.filter((s) => s.pickupT).map((s) => [psp[s.pspId], s.pickupT.toFixed(1), s.gateT.toFixed(1), pct(s.variance, 1), s.variance > d.settings.varianceThreshold ? "Review case" : "OK"]) },
          { title: "By dump site", header: ["Site", "Entries", "Tonnes", "Refused"], rows: d.sites.map((s) => { const g = d.gateLogs.filter((x) => x.siteId === s.id && inP(x.at)); return [s.name, g.filter((x) => !x.refused).length, g.reduce((a, x) => a + x.weightT, 0).toFixed(1), g.filter((x) => x.refused).length]; }) },
        ],
      };
    case "complaints": {
      const cs = d.complaints.filter((c) => inP(c.at));
      return {
        summary: [["Received", num(cs.length)], ["Closed in SLA", pct(k.slaRate)], ["Open now", num(k.openComplaints)], ["Escalated", num(cs.filter((c) => c.escalated).length)]],
        tables: [{ title: "By type", header: ["Type", "Owner dept", "SLA (h)", "Received", "Resolved", "Within SLA"], rows: (Object.keys(COMPLAINT_META) as ComplaintType[]).map((t) => { const x = cs.filter((c) => c.type === t); const r = x.filter((c) => c.resolvedAt); return [COMPLAINT_META[t].label, COMPLAINT_META[t].dept, d.settings.sla[t], x.length, r.length, pct(r.length ? r.filter((c) => ts(c.resolvedAt!) <= ts(c.dueAt)).length / r.length : 0)]; }) }],
      };
    }
    case "enforcement": {
      const cs = d.cases.filter((c) => inP(c.at));
      const res = d.cases.filter((c) => inP(c.outcomeAt));
      return {
        summary: [["Incidents", num(cs.length)], ["Resolved", num(res.length)], ["With final outcome", pct(res.length ? res.filter((c) => c.outcome).length / res.length : 1)], ["Fines paid", nairaK(res.filter((c) => c.outcome === "paid").reduce((a, c) => a + c.fine, 0))]],
        tables: [
          { title: "Outcomes", header: ["Outcome", "Cases"], rows: Object.entries(OUTCOME_META).map(([o, l]) => [l, res.filter((c) => c.outcome === o).length]) },
          { title: "By offence", header: ["Offence", "Reported", "Resolved"], rows: [...new Set(d.cases.map((c) => c.offence))].map((o) => [o, cs.filter((c) => c.offence === o).length, res.filter((c) => c.offence === o).length]) },
        ],
      };
    }
    case "industry": {
      const ms = d.manifests.filter((m) => inP(m.date));
      return {
        summary: [["Manifests", num(ms.length)], ["Flags", num(ms.filter((m) => m.flag).length)], ["Recyclables (kg)", num(ms.reduce((a, m) => a + m.weightKg, 0))], ["Awaiting vendor confirm", num(ms.filter((m) => !m.vendorConfirmed).length)]],
        tables: [
          { title: "Industries", header: ["Industry", "Manifests", "kg", "Flags"], rows: d.industries.map((i) => { const x = ms.filter((m) => m.industryId === i.id); return [i.name, x.length, num(x.reduce((a, m) => a + m.weightKg, 0)), x.filter((m) => m.flag).length]; }) },
          { title: "Vendors with flags", header: ["Vendor", "Flags"], rows: d.vendors.map((v) => [v.name, ms.filter((m) => m.vendorId === v.id && m.flag).length]).filter((r) => (r[1] as number) > 0) },
        ],
      };
    }
    default: {
      const pays = d.payments.filter((p) => p.status === "verified" && inP(p.at));
      return {
        summary: [["Premises enumerated", num(k.premises)], ["Enumeration vs estimate", pct(k.premises / Math.max(1, k.est))], ["E-service charge", kCompact(k.eCharge)], ["Waived transactions", num(k.waived)]],
        tables: [
          { title: "E-service charge by category & channel (FR-073)", header: ["Category", "Channel", "Transactions", "Charge (₦)", "Waived"], rows: (Object.keys(CATEGORY_META) as Category[]).flatMap((c) => Object.keys(CHANNEL_META).filter((ch) => CHANNEL_META[ch as keyof typeof CHANNEL_META].digital).map((ch) => { const x = pays.filter((p) => p.category === c && p.channel === ch); return [CATEGORY_META[c].label, CHANNEL_META[ch as keyof typeof CHANNEL_META].label, x.length, num(x.reduce((a, p) => a + p.eCharge, 0) / 100), x.filter((p) => !p.eCharge).length]; })).filter((r) => (r[2] as number) > 0) },
          { title: "Separation recorded at pickup (t)", header: ["Category", "Recyclable", "Biodegradable", "Non-bio", "Disposable"], rows: (["residential", "commercial", "market", "industrial"] as Category[]).map((c) => { const rs = d.runs.filter((r) => r.category === c && inP(r.date + "T12:00:00")); const s = (f: keyof (typeof rs)[number]["sep"]) => (rs.reduce((a, r) => a + r.sep[f], 0) / 1000).toFixed(1); return [CATEGORY_META[c].label, s("recyclable"), s("biodegradable"), s("nonBio"), s("disposable")]; }) },
        ],
      };
    }
  }
}
