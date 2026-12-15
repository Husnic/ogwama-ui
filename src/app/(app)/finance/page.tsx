"use client";

import { ArrowRight, Banknote, BellRing, CalendarClock, Landmark, Receipt, Search, ShieldAlert, Undo2, Webhook } from "lucide-react";
import { useMemo, useState } from "react";
import { RankBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import { PeriodPicker } from "@/components/widgets";
import { CATEGORY_META, CHANNEL_META, SERIES } from "@/lib/catalog";
import { cx, fdate, fdt, kCompact, nairaCompact, nairaK, num, pct } from "@/lib/format";
import { useData, usePeriod, useQueryParam, useScope } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { kpis, pspStats } from "@/lib/selectors";
import { useLgaMap, useMe, usePspMap, useStaffMap, useStore, useWardMap } from "@/lib/store";

type Tab = "overview" | "payments" | "settlements" | "recon" | "field" | "arrears" | "refunds";

export default function FinancePage() {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "overview";
  const { kind, setKind, offset, setOffset, period } = usePeriod("month");
  const k = useMemo(() => kpis(d, period, scope), [d, period, scope]);
  if (!can(me, "finance.view")) return <Forbidden what="collections & settlement" />;
  const openRecon = d.recon.filter((r) => r.status === "open").length;
  const pendRefunds = d.refunds.filter((r) => r.status === "pending").length;
  const overdueBatches = d.batches.filter((b) => !b.remittedAt && ts(b.remitDueAt) < ts(d.clock)).length;

  return (
    <div className="rise">
      <PageHeader
        eyebrow="M06 · Billing, payments & split settlement"
        title="Collections & settlement"
        sub="Every payment goes through one channel and is split at source by the category rule in force at billing. PSPs are settled automatically on the published calendar."
        right={<PeriodPicker kind={kind} setKind={setKind} offset={offset} setOffset={setOffset} label={period.label} />}
      />
      <Card>
        <div className="px-5 pt-5">
          <Tabs
            value={tab}
            onChange={(v) => setTabQ(v)}
            tabs={[
              { value: "overview", label: "Money flow" },
              { value: "payments", label: "Payments" },
              { value: "settlements", label: "PSP settlement" },
              { value: "recon", label: "Reconciliation", count: openRecon },
              { value: "field", label: "Field collections", count: overdueBatches },
              { value: "arrears", label: "Arrears" },
              { value: "refunds", label: "Refunds", count: pendRefunds },
            ]}
          />
        </div>
        <div className="mt-4 pb-2">
          {tab === "overview" && <Flow k={k} period={period} />}
          {tab === "payments" && <Payments period={period} />}
          {tab === "settlements" && <Settlements period={period} />}
          {tab === "recon" && <Recon />}
          {tab === "field" && <Field_ />}
          {tab === "arrears" && <Arrears />}
          {tab === "refunds" && <Refunds />}
        </div>
      </Card>
    </div>
  );
}

function Flow({ k, period }: { k: ReturnType<typeof kpis>; period: { from: Date; to: Date; label?: string } }) {
  const d = useData();
  const ps = useMemo(() => pspStats(d, period), [d, period]);
  const pspMap = usePspMap();
  const providerFees = useMemo(() => d.payments.filter((p) => p.status === "verified" && ts(p.at) >= period.from.getTime() && ts(p.at) <= period.to.getTime()).reduce((a, p) => a + p.providerFee, 0), [d.payments, period]);
  const payer = k.collected + k.eCharge + providerFees;
  const nodes = [
    { label: "PSP settlement accounts", v: k.pspShare, color: "bg-leaf text-white", sub: `${kCompact(k.settled)} settled · ${kCompact(k.unsettled)} next run` },
    { label: "Agency revenue account", v: k.agencyShare, color: "bg-brand text-on-brand", sub: "agency share of every bill" },
    { label: "Agency service-charge account", v: k.eCharge, color: "bg-sun text-white", sub: `1% e-service, cap ${nairaK(d.settings.eChargeCap)} · ${num(k.waived)} waived` },
    { label: "Payment provider", v: providerFees, color: "bg-ink-3 text-white", sub: "provider fee, passed to payer" },
  ];
  const cats = (Object.keys(k.byCategory) as (keyof typeof k.byCategory)[]).filter((c) => k.byCategory[c]);
  const top = Object.values(ps).filter((s) => s.collected).sort((a, b) => b.collected - a.collected).slice(0, 10);
  return (
    <div className="grid gap-5 px-5 pb-4 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <div className="rounded-3xl bg-surface-2 p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-surface px-4 py-3 shadow-sm">
              <div className="text-[11.5px] text-ink-3">Payers paid ({period.label})</div>
              <div className="text-[24px] font-bold tnum">{kCompact(payer)}</div>
              <div className="text-[11.5px] text-ink-3">QR page · USSD · transfer · card · mobile money · field</div>
            </div>
            <ArrowRight className="size-5 shrink-0 text-ink-3" />
            <div className="rounded-2xl bg-ink px-4 py-3 text-white">
              <div className="text-[11.5px] text-white/60">Split at payment</div>
              <div className="text-[15px] font-bold">Provider split (e.g. Paystack)</div>
              <div className="text-[11.5px] text-white/60">rule per category, frozen at billing</div>
            </div>
          </div>
          <div className="mt-5 space-y-3">
            {nodes.map((n) => (
              <div key={n.label} className="flex items-center gap-3">
                <div className="w-52 shrink-0 text-[12.5px]"><div className="font-semibold">{n.label}</div><div className="text-[11px] text-ink-3">{n.sub}</div></div>
                <div className="h-7 flex-1 overflow-hidden rounded-full bg-surface"><div className={cx("flex h-full items-center justify-end rounded-full pr-3 text-[11.5px] font-bold", n.color)} style={{ width: `${Math.max(6, (n.v / Math.max(1, payer)) * 100)}%` }}>{pct(n.v / Math.max(1, payer))}</div></div>
                <div className="w-20 text-right text-[13px] font-bold tnum">{kCompact(n.v)}</div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11.5px] text-ink-3">Split records sum exactly to each payment in kobo (FR-054). Field collections: PSP keeps its share and remits the agency share within {d.settings.remitWindowDays} working days.</p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {cats.map((c) => {
            const sp = d.splits.filter((s) => s.category === c && s.status === "active").sort((a, b) => b.from.localeCompare(a.from))[0];
            return (
              <div key={c} className="rounded-2xl border border-line p-3.5">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold"><span className="size-2 rounded-full" style={{ background: CATEGORY_META[c].color }} />{CATEGORY_META[c].label}</div>
                <div className="mt-1 text-[18px] font-bold tnum">{kCompact(k.byCategory[c])}</div>
                <div className="text-[11.5px] text-ink-3">split {sp?.pspPct}/{100 - (sp?.pspPct ?? 0)} PSP/agency</div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="xl:col-span-5">
        <div className="mb-2 text-[13px] font-bold">Collections by PSP</div>
        <RankBars data={top.map((s) => ({ id: s.pspId, label: pspMap[s.pspId]?.name.split(" ").slice(0, 3).join(" "), value: s.collected / 100 }))} fmt={nairaCompact} labelWidth={170} />
        <div className="mt-4 mb-2 text-[13px] font-bold">By channel</div>
        <RankBars data={Object.entries(k.byChannel).map(([c, v]) => ({ id: c, label: CHANNEL_META[c as keyof typeof CHANNEL_META].label, value: v / 100 })).sort((a, b) => b.value - a.value)} fmt={nairaCompact} color={SERIES[2]} labelWidth={170} />
      </div>
    </div>
  );
}

function Payments({ period }: { period: { from: Date; to: Date } }) {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const pspMap = usePspMap();
  const wardMap = useWardMap();
  const replay = useStore((s) => s.replayWebhook);
  const request = useStore((s) => s.requestRefund);
  const [q, setQ] = useState("");
  const [refund, setRefund] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const rows = useMemo(() => {
    const qq = q.toLowerCase();
    const pid = new Map(d.premises.map((p) => [p.id, p.pid]));
    return d.payments.filter((p) => (!scope || scope.has(p.wardId)) && ts(p.at) >= period.from.getTime() && ts(p.at) <= period.to.getTime() && (!qq || `${p.ref} ${pid.get(p.premisesId)}`.toLowerCase().includes(qq))).slice(-60).reverse();
  }, [d.payments, d.premises, scope, period, q]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
        <div className="relative w-72"><Search className="absolute top-3 left-3 size-4 text-ink-3" /><Input className="pl-9" placeholder="Provider ref or property ID" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="text-[12px] text-ink-3"><Webhook className="mb-0.5 inline size-3.5" /> Replay a webhook to see idempotency: hits increase, no duplicate payment.</span>
      </div>
      {msg && <p className="mx-5 mb-3 rounded-xl bg-good-soft px-3.5 py-2 text-[12.5px] text-good">{msg}</p>}
      <Table>
        <thead><tr><Th>Ref</Th><Th>Premises</Th><Th>Channel</Th><Th className="text-right">Bill</Th><Th className="text-right">E-svc</Th><Th className="text-right">Provider</Th><Th className="text-right">PSP / Agency</Th><Th>Settlement</Th><Th /></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <Td><div className="font-mono text-[12px] font-semibold">{p.ref}</div><div className="text-[11px] text-ink-3">{fdt(p.at)}</div></Td>
              <Td><div className="font-mono text-[12px]">{d.premises.find((x) => x.id === p.premisesId)?.pid}</div><div className="text-[11px] text-ink-3">{wardMap[p.wardId]?.name} · {pspMap[p.pspId]?.name.split(" ")[0]}</div></Td>
              <Td>{CHANNEL_META[p.channel].label}{p.status === "reversed" && <Badge tone="critical" className="ml-1">reversed</Badge>}</Td>
              <Td className="text-right tnum">{nairaK(p.amount)}</Td><Td className="text-right tnum">{nairaK(p.eCharge)}</Td><Td className="text-right tnum">{nairaK(p.providerFee)}</Td>
              <Td className="text-right text-[12px] tnum">{nairaK(p.pspShare)} / {nairaK(p.agencyShare)}</Td>
              <Td>{p.channel.startsWith("field") ? <Badge tone="warning">remittance</Badge> : p.settlementId ? <Badge tone="good">settled</Badge> : <Badge tone="info">next run</Badge>}</Td>
              <Td className="whitespace-nowrap">
                {CHANNEL_META[p.channel].digital && <button className="mr-2 text-[12px] font-semibold text-brand-ink hover:underline" onClick={() => { replay(p.id); setMsg(`Webhook replayed for ${p.ref} — ${p.webhookHits + 1} deliveries, still one payment record.`); }}>Replay ({p.webhookHits})</button>}
                {can(me, "refund.request") && p.status === "verified" && <button className="text-[12px] font-semibold text-ink-3 hover:text-crit" onClick={() => setRefund(p.id)}>Refund</button>}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Modal open={!!refund} onClose={() => setRefund(null)} title="Request refund / reversal">
        <p className="mb-3 text-[12.5px] text-ink-3">Needs a Finance approver who is not you (FR-060). On approval the payment is reversed and the bill reopens; settlement adjusts automatically.</p>
        <Field label="Reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Duplicate payment for same bill from two channels" /></Field>
        <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setRefund(null)}>Cancel</Button><Button variant="primary" onClick={() => { const r = request(refund!, reason); setMsg(r.ok ? "Refund request sent for approval." : r.error); setRefund(null); setReason(""); }}>Submit</Button></div>
      </Modal>
    </>
  );
}

function Settlements({ period }: { period: { from: Date; to: Date } }) {
  const me = useMe()!;
  const d = useData();
  const pspMap = usePspMap();
  const runSettlement = useStore((s) => s.runSettlement);
  const [msg, setMsg] = useState("");
  const pending = useMemo(() => {
    const m: Record<string, { n: number; amt: number }> = {};
    for (const p of d.payments) if (!p.settlementId && p.status === "verified" && !p.channel.startsWith("field")) { m[p.pspId] ??= { n: 0, amt: 0 }; m[p.pspId].n++; m[p.pspId].amt += p.pspShare; }
    return m;
  }, [d.payments]);
  const rows = d.settlements.filter((s) => ts(s.date) >= period.from.getTime() && ts(s.date) <= period.to.getTime()).slice().reverse();
  const totalPending = Object.values(pending).reduce((a, x) => a + x.amt, 0);
  return (
    <div className="px-5 pb-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl bg-brand-tint p-4">
        <CalendarClock className="size-6 text-brand-ink" />
        <div className="flex-1 text-[13px]">
          <div className="font-bold">Published calendar: every {d.settings.settlementEveryDays} working days at 10:00 (OR-15)</div>
          <div className="text-ink-2">Next run settles {kCompact(totalPending)} to {Object.keys(pending).length} PSPs. No PSP claims or cheques — statements are generated per PSP (FR-055).</div>
        </div>
        {can(me, "finance.settle") && <Button variant="primary" onClick={() => { const r = runSettlement(); setMsg(r.ok ? "Settlement run complete — statements issued." : r.error); }}><Banknote className="size-4" /> Run scheduled settlement now</Button>}
      </div>
      {msg && <p className="mb-3 rounded-xl bg-surface-2 px-3.5 py-2 text-[12.5px]">{msg}</p>}
      <Table>
        <thead><tr><Th>Statement</Th><Th>PSP</Th><Th>Paid</Th><Th>Covers</Th><Th className="text-right">Payments</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
        <tbody>
          {rows.slice(0, 60).map((s) => (
            <tr key={s.id}><Td className="font-semibold">{s.no}</Td><Td>{pspMap[s.pspId]?.name}</Td><Td>{fdt(s.paidAt)}</Td><Td className="text-ink-3">{fdate(s.periodFrom, "d MMM")} – {fdate(s.periodTo, "d MMM")}</Td><Td className="text-right tnum">{s.count}</Td><Td className="text-right font-semibold tnum">{nairaK(s.amount)}</Td><Td><Badge tone="good">{s.status}</Badge></Td></tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function Recon() {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const resolve = useStore((s) => s.resolveRecon);
  const KIND = { missing_webhook: "Provider statement line with no webhook", amount_mismatch: "Amount differs: statement vs payment", bank_credit_missing: "Settlement not yet credited by bank", duplicate_webhook: "Duplicate webhook (ignored, confirm)", unsettled: "Payment past settlement cut-off", unallocated_bulk: "Estate / CDC bulk payment not allocated to a bill (FR-057)" };
  const rows = d.recon.slice().reverse().slice(0, 60);
  return (
    <>
      <p className="px-5 pb-3 text-[12.5px] text-ink-3">FR-059 · daily match of provider statement ↔ payment records ↔ settlement records ↔ bank credits. Exceptions get an owner and a due date.</p>
      <Table>
        <thead><tr><Th>Date</Th><Th>Exception</Th><Th>Reference</Th><Th className="text-right">Amount</Th><Th>Owner</Th><Th>Due</Th><Th>Status</Th><Th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td>{fdate(r.date)}</Td><Td>{KIND[r.kind]}</Td><Td className="font-mono text-[12px]">{r.ref}</Td><Td className="text-right tnum">{nairaK(r.amount)}</Td><Td>{staffMap[r.ownerId]?.name}</Td>
              <Td className={cx(r.status === "open" && ts(r.dueAt) < ts(d.clock) && "font-semibold text-crit")}>{fdate(r.dueAt)}</Td>
              <Td><Badge tone={r.status === "open" ? "warning" : "good"}>{r.status}</Badge>{r.note && <div className="text-[11px] text-ink-3">{r.note}</div>}</Td>
              <Td>{r.status === "open" && can(me, "finance.reconcile") && <Button size="sm" onClick={() => resolve(r.id, "Matched manually against bank statement")}>Resolve</Button>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

function Field_() {
  const me = useMe()!;
  const d = useData();
  const pspMap = usePspMap();
  const approve = useStore((s) => s.approveBatch);
  const remit = useStore((s) => s.recordRemittance);
  const clear = useStore((s) => s.clearBlock);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const now = ts(d.clock);
  const blocked = d.psps.filter((p) => p.remittanceBlocked);
  const rows = d.batches.slice().reverse().slice(0, 60);
  const b = d.batches.find((x) => x.id === open);
  return (
    <div className="px-5 pb-4">
      {blocked.map((p) => (
        <div key={p.id} className="mb-3 flex items-center gap-3 rounded-2xl border border-crit/20 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <ShieldAlert className="size-5" />
          <span className="flex-1"><b>{p.name}</b>: next field batch blocked — repeated overdue remittances (FR-069). Recorded in the audit trail.</span>
          {can(me, "finance.field") && <Button size="sm" variant="danger" onClick={() => clear(p.id)}>Clear block</Button>}
        </div>
      ))}
      <p className="mb-3 text-[12.5px] text-ink-3">FR-065–069 · PSPs record cash/POS against the property ID with numbered receipts, upload batches, and remit the agency share within {d.settings.remitWindowDays} working days.</p>
      {msg && <p className="mb-3 rounded-xl bg-surface-2 px-3.5 py-2 text-[12.5px]">{msg}</p>}
      <Table>
        <thead><tr><Th>Batch</Th><Th>PSP</Th><Th>Uploaded</Th><Th className="text-right">Lines</Th><Th>Validation</Th><Th className="text-right">Agency share</Th><Th>Remit by</Th><Th>Remittance</Th><Th /></tr></thead>
        <tbody>
          {rows.map((x) => {
            const overdue = !x.remittedAt && ts(x.remitDueAt) < now;
            const exc = x.lines.filter((l) => !l.ok).length;
            return (
              <tr key={x.id} className={cx(overdue && "bg-crit-soft/40")}>
                <Td><button className="font-semibold hover:text-brand-ink" onClick={() => setOpen(x.id)}>{x.no}</button></Td><Td>{pspMap[x.pspId]?.name}</Td><Td>{fdate(x.uploadedAt)}</Td><Td className="text-right tnum">{x.lines.length}</Td>
                <Td>{exc ? <Badge tone="critical">{exc} exception{exc > 1 ? "s" : ""}</Badge> : <Badge tone={x.status === "approved" ? "good" : "info"}>{x.status}</Badge>}</Td>
                <Td className="text-right tnum">{nairaK(x.agencyDue)}</Td><Td className={cx(overdue && "font-semibold text-crit")}>{fdate(x.remitDueAt)}</Td>
                <Td>{x.remittedAt ? <span className="text-[12px] text-good">{fdate(x.remittedAt)}</span> : overdue ? <Badge tone="critical">Overdue</Badge> : <span className="text-[12px] text-ink-3">awaiting</span>}</Td>
                <Td className="whitespace-nowrap">
                  {can(me, "finance.field") && x.status !== "approved" && <Button size="sm" onClick={() => { const r = approve(x.id); setMsg(r.ok ? `${x.no} approved — premises statuses updated.` : r.error); }}>Approve</Button>}
                  {can(me, "finance.field") && x.status === "approved" && !x.remittedAt && <Button size="sm" onClick={() => remit(x.id)}>Match remittance</Button>}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <Modal open={!!b} onClose={() => setOpen(null)} title={`Batch ${b?.no ?? ""}`} wide>
        {b && (
          <Table>
            <thead><tr><Th>Receipt</Th><Th>Property ID</Th><Th className="text-right">Amount</Th><Th>Validation against open bills</Th></tr></thead>
            <tbody>{b.lines.map((l) => <tr key={l.receiptNo + l.pid}><Td className="font-mono text-[12px]">{l.receiptNo}</Td><Td className="font-mono text-[12px]">{l.pid}</Td><Td className="text-right tnum">{nairaK(l.amount)}</Td><Td>{l.ok ? <Badge tone="good">Matched</Badge> : <Badge tone="critical">{l.issue}</Badge>}</Td></tr>)}</tbody>
          </Table>
        )}
      </Modal>
    </div>
  );
}

function Arrears() {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const send = useStore((s) => s.sendReminders);
  const [sent, setSent] = useState(false);
  const rows = useMemo(() => {
    const prem = new Map(d.premises.map((p) => [p.id, p]));
    const by: Record<string, { n: number; amt: number; prem: Set<string> }> = {};
    for (const b of d.bills) {
      if (b.status !== "overdue") continue;
      const p = prem.get(b.premisesId);
      if (!p || (scope && !scope.has(p.wardId))) continue;
      by[p.wardId] ??= { n: 0, amt: 0, prem: new Set() };
      by[p.wardId].n++;
      by[p.wardId].amt += b.amount;
      by[p.wardId].prem.add(p.id);
    }
    return Object.entries(by).sort((a, b) => b[1].amt - a[1].amt);
  }, [d.bills, d.premises, scope]);
  const all = rows.flatMap(([, v]) => [...v.prem]);
  return (
    <div className="px-5 pb-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl bg-gold-soft p-4">
        <Receipt className="size-6 text-gold-ink" />
        <div className="flex-1 text-[13px]"><b>{num(rows.reduce((a, [, v]) => a + v.n, 0))} overdue bills</b> across {num(all.length)} premises · {kCompact(rows.reduce((a, [, v]) => a + v.amt, 0))} outstanding (FR-061)</div>
        {can(me, "finance.reconcile") || can(me, "finance.settle") ? <Button variant="primary" disabled={sent} onClick={() => { send(all); setSent(true); }}><BellRing className="size-4" /> {sent ? "Reminders queued" : "Send SMS / WhatsApp reminders"}</Button> : null}
      </div>
      <Table>
        <thead><tr><Th>Ward</Th><Th>LGA</Th><Th className="text-right">Premises in arrears</Th><Th className="text-right">Overdue bills</Th><Th className="text-right">Outstanding</Th></tr></thead>
        <tbody>{rows.slice(0, 80).map(([w, v]) => <tr key={w}><Td className="font-medium">{wardMap[w]?.name}</Td><Td>{lgaMap[wardMap[w]?.lgaId]?.name}</Td><Td className="text-right tnum">{v.prem.size}</Td><Td className="text-right tnum">{v.n}</Td><Td className="text-right font-semibold tnum">{nairaK(v.amt)}</Td></tr>)}</tbody>
      </Table>
    </div>
  );
}

function Refunds() {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const decide = useStore((s) => s.decideRefund);
  const [msg, setMsg] = useState("");
  return (
    <div className="px-5 pb-4">
      {msg && <p className="mb-3 rounded-xl bg-surface-2 px-3.5 py-2 text-[12.5px]">{msg}</p>}
      {!d.refunds.length && <p className="py-10 text-center text-[13px] text-ink-3"><Undo2 className="mx-auto mb-2 size-5" />No refunds yet. A Finance Officer can request one from the Payments tab; a different Finance Approver decides.</p>}
      {d.refunds.length > 0 && (
        <Table>
          <thead><tr><Th>Payment</Th><Th className="text-right">Amount</Th><Th>Reason</Th><Th>Requested</Th><Th>Status</Th><Th /></tr></thead>
          <tbody>
            {d.refunds.map((r) => (
              <tr key={r.id}>
                <Td className="font-mono text-[12px]">{d.payments.find((p) => p.id === r.paymentId)?.ref}</Td><Td className="text-right tnum">{nairaK(r.amount)}</Td><Td>{r.reason}</Td><Td>{staffMap[r.requestedBy]?.name}<div className="text-[11px] text-ink-3">{fdt(r.requestedAt)}</div></Td>
                <Td><Badge tone={r.status === "pending" ? "warning" : r.status === "approved" ? "good" : "neutral"}>{r.status}</Badge>{r.decidedBy && <div className="text-[11px] text-ink-3">{staffMap[r.decidedBy]?.name}</div>}</Td>
                <Td className="whitespace-nowrap">{r.status === "pending" && can(me, "refund.approve") && <><Button size="sm" variant="primary" onClick={() => { const x = decide(r.id, true); setMsg(x.ok ? "Approved — payment reversed, settlement adjusts." : x.error); }}>Approve</Button> <Button size="sm" onClick={() => { const x = decide(r.id, false); setMsg(x.ok ? "Rejected." : x.error); }}>Reject</Button></>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-ink-3"><Landmark className="size-3.5" /> Treasury / single-account remittance is supported as a routing option (FR-063, open decision in Part 5).</p>
    </div>
  );
}
