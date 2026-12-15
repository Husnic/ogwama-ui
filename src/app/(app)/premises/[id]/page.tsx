"use client";

import { ArrowLeft, ExternalLink, RefreshCcw, ShieldCheck, Webhook } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { StatusBadge } from "@/components/panels";
import { QrArt } from "@/components/qr";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, KeyValue, Modal, PageHeader, Table, Td, Th } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { CATEGORY_META, CHANNEL_META, COMPLAINT_META, COMPLAINT_STATUS, PARENT_META, PREMISES_STATUS, RUN_STATUS } from "@/lib/catalog";
import { feeLines } from "@/lib/fees";
import { fdate, fdt, nairaK } from "@/lib/format";
import { useData } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { activeAllocations } from "@/lib/selectors";
import { useLgaMap, useMe, usePspMap, useStaffMap, useStore, useWardMap } from "@/lib/store";

export default function PremisesDetail() {
  const { id } = useParams<{ id: string }>();
  const me = useMe()!;
  const d = useData();
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const pspMap = usePspMap();
  const staffMap = useStaffMap();
  const verify = useStore((s) => s.verifyPremises);
  const replace = useStore((s) => s.replaceSticker);
  const replay = useStore((s) => s.replayWebhook);
  const [sticker, setSticker] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const p = d.premises.find((x) => x.id === id);
  if (!p) return <Empty title="Premises not found" />;
  const w = wardMap[p.wardId];
  const alloc = activeAllocations(d).get(`${p.wardId}|${p.category}`);
  const bills = d.bills.filter((b) => b.premisesId === id).sort((a, b) => b.period.localeCompare(a.period));
  const pays = d.payments.filter((x) => x.premisesId === id).sort((a, b) => b.at.localeCompare(a.at));
  const runs = d.runs.filter((r) => r.wardId === p.wardId && r.category === p.category).slice(-8).reverse();
  const complaints = d.complaints.filter((c) => c.premisesId === id);
  const parent = d.parents.find((x) => x.id === p.parentId);
  const open = bills.filter((b) => b.status !== "paid");
  const owed = open.reduce((a, b) => a + b.amount, 0);
  const fee = feeLines(owed, d.settings, { waived: !!p.waiver && d.settings.waivers[p.waiver] });

  return (
    <div className="rise">
      <Link href="/premises" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-ink"><ArrowLeft className="size-4" /> Premises register</Link>
      <PageHeader
        eyebrow={`${CATEGORY_META[p.category].label} · ${w?.name}, ${lgaMap[w?.lgaId]?.name}`}
        title={<span className="font-mono">{p.pid}</span>}
        sub={`${p.name} · ${p.address}`}
        right={
          <>
            <StatusBadge meta={PREMISES_STATUS} value={p.status} />
            {p.status === "unverified" && can(me, "premises.verify") && <Button variant="primary" onClick={() => verify(p.id)}><ShieldCheck className="size-4" /> Verify & issue sticker</Button>}
            {p.sticker && <Button onClick={() => window.open(`/qr/${p.pid}`, "_blank")}><ExternalLink className="size-4" /> Resident QR page</Button>}
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-4">
          <CardHeader title="QR sticker" sub="FR-044 · batch, issue date, replacement log" />
          <div className="flex flex-col items-center gap-3 px-5 pt-4 pb-5">
            {p.sticker ? (
              <>
                <div className="rounded-2xl border-4 border-brand p-2"><QrArt value={p.pid} /></div>
                <div className="text-center text-[12.5px]">
                  <div className="font-mono font-bold">{p.pid}</div>
                  <div className="text-ink-3">Batch {p.sticker.batch} · issued {fdate(p.sticker.issuedAt)}</div>
                  {p.sticker.replacements?.map((r) => <div key={r.at} className="text-ink-3">Replaced {fdate(r.at)} — {r.reason}</div>)}
                </div>
                {can(me, "premises.verify") && <Button size="sm" onClick={() => setSticker(true)}><RefreshCcw className="size-3.5" /> Replace sticker</Button>}
              </>
            ) : (
              <p className="py-8 text-center text-[12.5px] text-ink-3">Sticker is issued once the premises is verified.</p>
            )}
          </div>
        </Card>
        <Card className="xl:col-span-4">
          <CardHeader title="Record" />
          <div className="px-5 pb-4">
            <KeyValue items={[
              ["Assigned PSP", alloc ? <Link className="hover:text-brand-ink" href={`/psps/${alloc.pspId}`}>{pspMap[alloc.pspId]?.name}</Link> : <span className="text-sun">No active PSP</span>],
              ["Parent entity", parent ? `${parent.name} (${PARENT_META[parent.type]})` : "—"],
              ["Units / occupants", `${p.units} / ~${p.occupants}`],
              ["Postcode (FR-048)", p.postcode],
              ["GPS pin", `${p.gps[0]}, ${p.gps[1]}`],
              ["Payment route", p.field ? "Field collection (digital-gap area)" : "Digital channel"],
              ["E-service waiver", p.waiver ? p.waiver.replace("_", " ") : "—"],
              ["Enumerated", `${fdate(p.enumeratedAt)} · ${staffMap[p.enumeratedBy]?.name ?? "officer"}`],
              ["Verified", fdate(p.verifiedAt)],
              ["Occupant phone", p.phone],
            ]} />
            <div className="mt-4 rounded-2xl bg-surface-2 p-3.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold tracking-wide text-ink-3 uppercase">Owner / landlord</span>
                <Badge tone={p.owner?.billTo === "owner" ? "warning" : "neutral"}>Bills to {p.owner?.billTo === "owner" ? "owner" : "occupant"}</Badge>
              </div>
              {p.owner ? (
                <div className="space-y-0.5 text-[13px]">
                  <div className="font-semibold">{p.owner.name}{p.owner.occupies && <span className="font-normal text-ink-3"> · occupies the premises</span>}</div>
                  <div className="text-ink-2">{p.owner.phone}</div>
                  <div className="text-ink-2">{p.owner.email ?? <span className="text-ink-3">No email on record</span>}</div>
                </div>
              ) : (
                <div className="text-[12.5px] text-ink-3">Not captured</div>
              )}
            </div>
          </div>
        </Card>
        <Card className="overflow-hidden xl:col-span-4">
          <CardHeader title="Location" sub={`${w?.name} ward`} />
          <div className="p-4 pt-3"><WardMap compact selected={p.wardId} dots={[{ id: p.id, xy: p.xy, color: "#ef6a10", r: 4 }]} height={280} /></div>
          <div className="mx-5 mb-5 rounded-2xl bg-surface-2 p-3.5 text-[12.5px]">
            <div className="flex justify-between"><span className="text-ink-3">Outstanding</span><b className="tnum">{nairaK(owed)}</b></div>
            <div className="flex justify-between"><span className="text-ink-3">E-service charge (1%, cap)</span><span className="tnum">{nairaK(fee.eCharge)}</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Provider fee</span><span className="tnum">{nairaK(fee.providerFee)}</span></div>
            <div className="mt-1 flex justify-between border-t border-line pt-1"><span>Payer total</span><b className="tnum">{nairaK(fee.total)}</b></div>
          </div>
        </Card>

        <Card className="xl:col-span-6">
          <CardHeader title="Bills" sub="FR-050 · monthly cycle; split rule frozen at billing time" />
          <Table>
            <thead><tr><Th>Period</Th><Th>Issued</Th><Th>Due</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id}><Td className="font-semibold">{b.period}</Td><Td>{fdate(b.issuedAt)}</Td><Td>{fdate(b.dueAt)}</Td><Td className="text-right tnum">{nairaK(b.amount)}</Td><Td><Badge tone={b.status === "paid" ? "good" : b.status === "overdue" ? "critical" : "info"}>{b.status}</Badge></Td></tr>
              ))}
              {!bills.length && <tr><Td colSpan={5} className="py-8 text-center text-ink-3">No bills — ward not yet live or premises unallocated.</Td></tr>}
            </tbody>
          </Table>
        </Card>
        <Card className="xl:col-span-6">
          <CardHeader title="Payments & split records" sub="Confirmed only by verified, idempotent provider webhook (FR-053)" />
          <Table>
            <thead><tr><Th>Ref</Th><Th>Channel</Th><Th className="text-right">Bill</Th><Th className="text-right">PSP / Agency</Th><Th className="text-right">E-svc</Th><Th>Webhook</Th></tr></thead>
            <tbody>
              {pays.map((x) => (
                <tr key={x.id}>
                  <Td><div className="font-mono text-[12px] font-semibold">{x.ref}</div><div className="text-[11px] text-ink-3">{fdt(x.at)}{x.receiptNo && ` · ${x.receiptNo}`}</div></Td>
                  <Td>{CHANNEL_META[x.channel].label}{x.status === "reversed" && <Badge className="ml-1" tone="critical">reversed</Badge>}</Td>
                  <Td className="text-right tnum">{nairaK(x.amount)}</Td>
                  <Td className="text-right tnum text-[12px]">{nairaK(x.pspShare)} / {nairaK(x.agencyShare)}<div className="text-[11px] text-ink-3">{x.splitPct}/{100 - x.splitPct}</div></Td>
                  <Td className="text-right tnum">{nairaK(x.eCharge)}</Td>
                  <Td>
                    {CHANNEL_META[x.channel].digital ? (
                      <button className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-ink hover:underline" title="Replay the provider webhook to prove idempotency" onClick={() => { replay(x.id); setNote(`Webhook for ${x.ref} replayed (${x.webhookHits + 1} deliveries) — no second payment created.`); }}>
                        <Webhook className="size-3.5" /> {x.webhookHits}× · replay
                      </button>
                    ) : <span className="text-[12px] text-ink-3">batch</span>}
                  </Td>
                </tr>
              ))}
              {!pays.length && <tr><Td colSpan={6} className="py-8 text-center text-ink-3">No payments yet.</Td></tr>}
            </tbody>
          </Table>
          {note && <p className="mx-5 my-3 rounded-xl bg-good-soft px-3.5 py-2.5 text-[12.5px] text-good">{note}</p>}
        </Card>
        <Card className="xl:col-span-6">
          <CardHeader title="Recent scheduled pickups" sub={`${CATEGORY_META[p.category].label} round in ${w?.name}`} />
          <ul className="divide-y divide-line/70 px-5 pb-3">
            {runs.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2.5 text-[12.5px]">
                <span className="w-24 font-semibold">{fdate(r.date, "EEE d MMM")}</span>
                <span className="flex-1 text-ink-3">{r.window[0]}:00–{r.window[1]}:00 · {pspMap[r.pspId]?.name}{r.reasonCode && ` · ${r.reasonCode}`}</span>
                <StatusBadge meta={RUN_STATUS} value={r.status} />
              </li>
            ))}
            {!runs.length && <li className="py-8 text-center text-ink-3">No pickup rounds logged.</li>}
          </ul>
        </Card>
        <Card className="xl:col-span-6">
          <CardHeader title="Complaints from this premises" />
          <ul className="divide-y divide-line/70 px-5 pb-3">
            {complaints.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5 text-[12.5px]">
                <Link href={`/complaints?id=${c.id}`} className="font-mono font-semibold hover:text-brand-ink">{c.ref}</Link>
                <span className="flex-1 text-ink-2">{COMPLAINT_META[c.type].label} · {c.text}</span>
                <StatusBadge meta={COMPLAINT_STATUS} value={c.status} />
              </li>
            ))}
            {!complaints.length && <li className="py-8 text-center text-ink-3">None.</li>}
          </ul>
        </Card>
      </div>
      <Modal open={sticker} onClose={() => setSticker(false)} title="Replace QR sticker">
        <Field label="Reason (kept in the replacement log)"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Damaged / removed / repainted wall" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setSticker(false)}>Cancel</Button>
          <Button variant="primary" disabled={!reason} onClick={() => { replace(p.id, reason); setSticker(false); setReason(""); }}>Issue replacement</Button>
        </div>
      </Modal>
    </div>
  );
}
