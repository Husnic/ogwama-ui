"use client";

import { ArrowLeft, Building2, FileCheck2, Mail, MapPin, Phone, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { GroupedBars } from "@/components/charts";
import { StatusBadge } from "@/components/panels";
import { ReviewDialog } from "@/components/psp-review";
import { Badge, Button, Card, CardHeader, Empty, KeyValue, PageHeader, Table, Td, Th } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { Stat } from "@/components/widgets";
import { CATEGORY_META, LICENCE_META, SERIES } from "@/lib/catalog";
import { cx, fdate, kCompact, nairaK, num, pct, tonnes } from "@/lib/format";
import { useData, usePeriod } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { activeAllocations, pspStats } from "@/lib/selectors";
import { licenceState, useLgaMap, useMe, useStore, useWardMap } from "@/lib/store";

export default function PspPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe()!;
  const d = useData();
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const { period } = usePeriod("quarter");
  const clearBlock = useStore((s) => s.clearBlock);
  const [review, setReview] = useState(false);
  const p = d.psps.find((x) => x.id === id);
  const s = useMemo(() => pspStats(d, period)[id], [d, period, id]);
  const allocs = useMemo(() => [...activeAllocations(d).values()].filter((a) => a.pspId === id), [d, id]);
  const quarters = useMemo(() => {
    const now = new Date(d.clock);
    return [3, 2, 1, 0].map((i) => {
      const qStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 - 3 * i, 1);
      const qEnd = new Date(qStart.getFullYear(), qStart.getMonth() + 3, 0, 23, 59);
      const st = pspStats(d, { from: qStart, to: qEnd > now ? now : qEnd })[id];
      return { label: `Q${Math.floor(qStart.getMonth() / 3) + 1} ${qStart.getFullYear()}`, score: st?.score ?? 0, onTime: Math.round((st?.onTimePct ?? 0) * 100), runs: st?.runs ?? 0 };
    });
  }, [d, id]);
  if (!p || !s) return <Empty title="PSP not found" />;
  const st = licenceState(p, ts(d.clock), d.settings);
  const vehicles = d.vehicles.filter((v) => v.pspId === id);
  const settlements = d.settlements.filter((x) => x.pspId === id).slice(-12).reverse();
  const batches = d.batches.filter((b) => b.pspId === id).slice(-8).reverse();
  const wardIds = [...new Set(allocs.map((a) => a.wardId))];
  const colors = Object.fromEntries(wardIds.map((w) => [w, "#f5c518"]));
  const lgas = [...new Set(wardIds.map((w) => wardMap[w]?.lgaId))].filter(Boolean);

  return (
    <div className="rise">
      <Link href="/psps" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-ink"><ArrowLeft className="size-4" /> PSPs</Link>
      <PageHeader
        eyebrow={`${p.code} · ${p.cac} · TIN ${p.tin}`}
        title={p.name}
        sub={<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1"><span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{p.address}</span><span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{p.phone}</span><span className="inline-flex items-center gap-1"><Mail className="size-3.5" />{p.email}</span></span>}
        right={
          <div className="flex items-center gap-2">
            <StatusBadge meta={LICENCE_META} value={st} />
            {p.application && !p.application.decision && <Button variant="primary" onClick={() => setReview(true)}><FileCheck2 className="size-4" /> Review {p.application.kind}</Button>}
          </div>
        }
      />
      {(st === "grace" || st === "suspended" || p.remittanceBlocked) && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-crit/20 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <ShieldAlert className="size-5" />
          <span className="flex-1">
            {st === "suspended" && `Licence suspended after the ${d.settings.licenceGraceDays}-day grace period — this PSP cannot receive new allocations and its ${wardIds.length} wards are flagged for reassignment (FR-013). `}
            {st === "grace" && `Licence expired ${fdate(p.licence.expiresAt)} — in grace period. Renewal reminders were sent at 60, 30 and 7 days. `}
            {p.remittanceBlocked && "Field batches are blocked: repeated overdue remittances (FR-069)."}
          </span>
          {p.remittanceBlocked && can(me, "finance.field") && <Button size="sm" variant="danger" onClick={() => clearBlock(p.id)}>Clear block</Button>}
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="grid grid-cols-2 content-start gap-3 xl:col-span-7 xl:grid-cols-3">
          <Stat label="Scorecard (quarter)" value={s.runs ? s.score : "—"} hint="FR-140 composite" />
          <Stat label="On-time pickups" value={pct(s.onTimePct)} hint={`${s.missed} missed of ${s.runs}`} />
          <Stat label="Resident confirmation" value={pct(s.confirmRate)} hint="QR confirmations / served" />
          <Stat label="Complaints / 100 premises" value={s.complaintRate.toFixed(1)} hint={`${s.complaints} complaints · ${s.disputes} disputes`} />
          <Stat label="Tonnage reconciliation" value={pct(s.reconScore)} hint={`${tonnes(s.gateT)} at gate vs ${tonnes(s.pickupT)} picked`} />
          <Stat label="PSP share settled" value={kCompact(s.settled)} hint={`${kCompact(s.pending)} pending next run`} />
        </div>
        <Card className="overflow-hidden xl:col-span-5">
          <CardHeader title="Allocated wards" sub={`${wardIds.length} wards · ${num(s.premises)} premises / capacity ${num(p.capacity)} (${pct(s.capacityUse)})`} />
          <div className="p-4 pt-3"><WardMap compact colors={colors} focusLgas={lgas.length ? lgas : null} height={300} /></div>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader title="Quarterly scorecards" sub="Shared with the PSP automatically (FR-141); last four shown at renewal (FR-142)" />
          <div className="px-3 pb-3"><GroupedBars data={quarters} x="label" keys={[{ key: "score", name: "Score", color: SERIES[0] }, { key: "onTime", name: "On-time %", color: SERIES[2] }]} fmt={num} height={220} /></div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHeader title="Licence" />
          <div className="px-5 pb-4">
            <KeyValue items={[["Licence no.", p.licence.no], ["Issued", fdate(p.licence.issuedAt)], ["Expires", fdate(p.licence.expiresAt)], ["Annual fee", nairaK(p.licence.fee)], ["Categories", p.categories.map((c) => CATEGORY_META[c].label).join(", ")], ["Vendor licence", p.vendorLicence ? `${p.vendorLicence.no}` : "—"], ["Settlement account", `${p.bank.name} · ${p.bank.account}`], ["Provider subaccount", p.bank.subaccount || "—"], ["Receipt series", `${p.receiptSeries.prefix}-00001 … ${p.receiptSeries.to} · next ${p.receiptSeries.next}`]]} />
          </div>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader title="Settlement statements" sub="Automatic, on the published calendar — no manual claims (FR-055)" />
          <Table>
            <thead><tr><Th>Statement</Th><Th>Paid</Th><Th>Payments covered</Th><Th className="text-right">Count</Th><Th className="text-right">Amount</Th></tr></thead>
            <tbody>
              {settlements.map((x) => (
                <tr key={x.id}><Td className="font-semibold">{x.no}</Td><Td>{fdate(x.paidAt, "d MMM, HH:mm")}</Td><Td className="text-ink-3">{fdate(x.periodFrom, "d MMM")} – {fdate(x.periodTo, "d MMM")}</Td><Td className="text-right tnum">{x.count}</Td><Td className="text-right font-semibold tnum">{nairaK(x.amount)}</Td></tr>
              ))}
              {!settlements.length && <tr><Td colSpan={5} className="py-8 text-center text-ink-3">No settlements yet.</Td></tr>}
            </tbody>
          </Table>
        </Card>
        <Card className="xl:col-span-5">
          <CardHeader title="Fleet" sub={`${vehicles.length} registered vehicles`} />
          <ul className="divide-y divide-line/70 px-5 pb-3">
            {vehicles.map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-2.5 text-[12.5px]">
                <Building2 className="size-4 text-ink-3" />
                <span className="flex-1"><b>{v.plate}</b> · {v.type} · {v.capacityT}t <span className="text-ink-3">· {v.driver}</span></span>
                <Badge tone={v.inspection === "passed" ? "good" : v.inspection === "due" ? "warning" : "critical"}>{v.inspection}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="xl:col-span-12">
          <CardHeader title="Field collection batches" sub="Cash/POS in digital-gap areas: numbered receipts, bulk validation, remittance window" />
          <Table>
            <thead><tr><Th>Batch</Th><Th>Uploaded</Th><Th className="text-right">Lines</Th><Th>Status</Th><Th className="text-right">Agency share due</Th><Th>Remit by</Th><Th>Remitted</Th></tr></thead>
            <tbody>
              {batches.map((b) => {
                const overdue = !b.remittedAt && ts(b.remitDueAt) < ts(d.clock);
                return (
                  <tr key={b.id}>
                    <Td className="font-semibold">{b.no}</Td><Td>{fdate(b.uploadedAt)}</Td><Td className="text-right tnum">{b.lines.length}{b.lines.some((l) => !l.ok) && <span className="text-crit"> ({b.lines.filter((l) => !l.ok).length} exc.)</span>}</Td>
                    <Td><Badge tone={b.status === "approved" ? "good" : b.status === "exceptions" ? "critical" : "info"}>{b.status}</Badge></Td>
                    <Td className="text-right tnum">{nairaK(b.agencyDue)}</Td><Td className={cx(overdue && "font-semibold text-crit")}>{fdate(b.remitDueAt)}</Td><Td>{b.remittedAt ? fdate(b.remittedAt) : overdue ? <Badge tone="critical">Overdue</Badge> : "—"}</Td>
                  </tr>
                );
              })}
              {!batches.length && <tr><Td colSpan={7} className="py-8 text-center text-ink-3">This PSP has no field-collection premises.</Td></tr>}
            </tbody>
          </Table>
        </Card>
      </div>
      <p className="mt-5 text-[11.5px] text-ink-3">Wards served: {wardIds.map((w) => wardMap[w]?.name).slice(0, 40).join(", ")}{wardIds.length > 40 ? "…" : ""} · LGAs: {lgas.map((l) => lgaMap[l!]?.name).join(", ")}</p>
      {review && <ReviewDialog pspId={p.id} onClose={() => setReview(false)} />}
    </div>
  );
}
