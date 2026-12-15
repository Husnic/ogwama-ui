"use client";

import { AlertTriangle, Factory, FileCheck2, Lock, Plus, Recycle, Receipt, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { CATEGORY_META, RUN_STATUS } from "@/lib/catalog";
import { cx, fdate, fdt, nairaK, num } from "@/lib/format";
import { feeLines } from "@/lib/fees";
import { useData } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { licenceState, usePartner, useStore, useWardMap } from "@/lib/store";
import type { Manifest } from "@/lib/types";
import { StatusBadge } from "../panels";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, Select, Table, Td, Th } from "../ui";
import { MiniStat } from "../widgets";
import { Flash, LicenceCard, PendingState, TeamTab } from "./common";

const MATERIALS = ["PET", "HDPE", "Cartons", "Scrap metal", "Glass", "Aluminium cans", "Paper", "Pallets"];

export const vendorTabs = (role: string, pending: number) => [
  { value: "overview", label: "Overview" },
  { value: "manifests", label: "Manifests", count: pending },
  { value: "industries", label: "Designated industries" },
  { value: "licence", label: "Licence" },
  ...(role === "admin" ? [{ value: "team", label: "Team" }] : []),
];
export const industryTabs = (role: string, pending: number) => [
  { value: "overview", label: "Overview" },
  { value: "manifests", label: "Recyclables handovers", count: pending },
  { value: "bills", label: "Invoices" },
  { value: "vendors", label: "Designated vendors" },
  ...(role === "admin" ? [{ value: "team", label: "Team" }] : []),
];

function ManifestList({ side, list, orgId }: { side: "industry" | "vendor"; list: Manifest[]; orgId: string }) {
  const d = useData();
  const confirm = useStore((s) => s.confirmManifestAs);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [open, setOpen] = useState(false);
  const ind = Object.fromEntries(d.industries.map((i) => [i.id, i]));
  const ven = Object.fromEntries(d.vendors.map((v) => [v.id, v]));
  return (
    <Card>
      <CardHeader
        title="Manifests"
        sub="FR-022 · every handover is a two-party manifest. Once both sides confirm it locks; corrections create a new version."
        right={<Button variant="primary" size="sm" onClick={() => setOpen(true)}><Plus className="size-3.5" /> {side === "industry" ? "Record handover" : "Record purchase"}</Button>}
      />
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Manifest</Th><Th>{side === "industry" ? "Vendor" : "Industry"}</Th><Th>Material</Th><Th className="text-right">Weight</Th><Th>Confirmations</Th><Th>Compliance</Th><Th /></tr></thead>
        <tbody>
          {list.length === 0 && <tr><Td colSpan={7}><Empty title="No manifests yet" /></Td></tr>}
          {list.slice(0, 80).map((m) => {
            const mine = side === "industry" ? m.industryConfirmed : m.vendorConfirmed;
            const theirs = side === "industry" ? m.vendorConfirmed : m.industryConfirmed;
            const locked = m.industryConfirmed && m.vendorConfirmed;
            return (
              <tr key={m.id} className={cx(m.flag && "bg-crit-soft/30")}>
                <Td><div className="font-mono text-[12px] font-semibold">{m.no}</div><div className="text-[11px] text-ink-3">{fdate(m.date)} · v{m.version}</div></Td>
                <Td>{side === "industry" ? ven[m.vendorId]?.name : ind[m.industryId]?.name}</Td>
                <Td>{m.material}</Td>
                <Td className="text-right tnum">{num(m.weightKg)} kg</Td>
                <Td>{locked ? <Badge tone="good"><Lock className="mr-1 inline size-3" />Locked</Badge> : <span className="text-[12px]">{mine ? "You ✓" : "You pending"} · {theirs ? "Them ✓" : "Them pending"}</span>}</Td>
                <Td>{m.flag === "non_designated" ? <Badge tone="critical">Non-designated</Badge> : m.flag === "weight_mismatch" ? <Badge tone="warning">Weight mismatch</Badge> : <Badge tone="good">OK</Badge>}</Td>
                <Td>{!mine && <Button size="sm" variant="primary" onClick={() => { const r = confirm(m.id, side); setMsg(r.ok ? { ok: true, t: `${m.no} confirmed${theirs ? " — now locked" : ""}.` } : { ok: false, t: r.error }); }}>Confirm</Button>}</Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {open && <NewManifest side={side} orgId={orgId} onClose={() => setOpen(false)} onDone={(t) => setMsg({ ok: true, t })} />}
    </Card>
  );
}

function NewManifest({ side, orgId, onClose, onDone }: { side: "industry" | "vendor"; orgId: string; onClose: () => void; onDone: (t: string) => void }) {
  const d = useData();
  const openM = useStore((s) => s.openManifest);
  const now = ts(d.clock);
  const industries = d.industries.filter((i) => i.status !== "pending" && i.status !== "rejected");
  const vendors = d.vendors.filter((v) => { const st = licenceState(v, now, d.settings); return st !== "pending" && st !== "rejected"; });
  const myInd = side === "industry" ? d.industries.find((i) => i.id === orgId) : null;
  const [other, setOther] = useState(side === "industry" ? myInd?.vendorIds[0] ?? "" : industries.find((i) => i.vendorIds.includes(orgId))?.id ?? "");
  const [material, setMaterial] = useState(MATERIALS[0]);
  const [kg, setKg] = useState(500);
  const [err, setErr] = useState("");
  const industryId = side === "industry" ? orgId : other;
  const vendorId = side === "vendor" ? orgId : other;
  const designated = d.industries.find((i) => i.id === industryId)?.vendorIds.includes(vendorId);
  return (
    <Modal open onClose={onClose} title={side === "industry" ? "Record recyclables handover" : "Record recyclables purchase"}>
      <div className="grid gap-3 sm:grid-cols-2">
        {side === "industry" ? (
          <Field label="Vendor" className="sm:col-span-2"><Select value={other} onChange={(e) => setOther(e.target.value)} options={[{ value: "", label: "Choose vendor…" }, ...vendors.map((v) => ({ value: v.id, label: `${v.name}${myInd?.vendorIds.includes(v.id) ? " — designated" : ""}` }))]} /></Field>
        ) : (
          <Field label="Industry" className="sm:col-span-2"><Select value={other} onChange={(e) => setOther(e.target.value)} options={[{ value: "", label: "Choose industry…" }, ...industries.map((i) => ({ value: i.id, label: `${i.name}${i.vendorIds.includes(orgId) ? " — designated" : ""}` }))]} /></Field>
        )}
        <Field label="Material"><Select value={material} onChange={(e) => setMaterial(e.target.value)} options={MATERIALS.map((m) => ({ value: m, label: m }))} /></Field>
        <Field label="Weight (kg)"><Input type="number" value={kg} onChange={(e) => setKg(Number(e.target.value))} /></Field>
      </div>
      {other && !designated && <p className="mt-3 flex items-start gap-2 rounded-xl bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />This vendor is not designated for this industry. The manifest will be recorded but raises a compliance flag to the Commercial department (FR-021).</p>}
      <p className="mt-3 text-[12px] text-ink-3">A photo of the load and the weighbridge ticket are attached from the mobile app. The other party confirms to lock it.</p>
      {err && <p className="mt-2 text-[12.5px] font-medium text-crit">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { const r = openM({ industryId, vendorId, material, weightKg: kg, by: side }); if (r.ok) { onDone(`Manifest opened — awaiting ${side === "industry" ? "vendor" : "industry"} confirmation.`); onClose(); } else setErr(r.error); }}>Submit manifest</Button>
      </div>
    </Modal>
  );
}

/* ── Vendor ─────────────────────────────────────────────────────────── */
export function VendorPortal({ tab }: { tab: string }) {
  const me = usePartner()!;
  const d = useData();
  const v = d.vendors.find((x) => x.id === me.acc.orgId)!;
  const renew = useStore((s) => s.vendorRenew);
  const list = useMemo(() => d.manifests.filter((m) => m.vendorId === v.id).slice().reverse(), [d.manifests, v.id]);
  if (v.licence.status === "pending" || v.licence.status === "rejected") {
    return (
      <PendingState title="Vendor licence application in review" rejected={v.licence.status === "rejected"} reason={v.application?.reason}
        steps={[
          { label: "Application and documents submitted", done: true, note: `${v.docs?.length ?? 0} documents · ${fdate(v.application?.submittedAt)}` },
          { label: "Commercial department review (documents, equipment check)", done: false },
          { label: "Licence issued — industries can designate you", done: false },
        ]} />
    );
  }
  const desig = d.industries.filter((i) => i.vendorIds.includes(v.id));
  const flags = list.filter((m) => m.flag).length;
  const pending = list.filter((m) => !m.vendorConfirmed).length;
  return (
    <>
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MiniStat accent label="Designated industries" value={desig.length} icon={<Factory className="size-5" />} />
            <MiniStat label="Awaiting your confirmation" value={pending} icon={<FileCheck2 className="size-5" />} />
            <MiniStat label="Bought, this month" value={`${num(list.filter((m) => m.date.slice(0, 7) === d.clock.slice(0, 7)).reduce((a, m) => a + m.weightKg, 0) / 1000)}t`} icon={<Recycle className="size-5" />} />
            <MiniStat label="Compliance flags" value={flags} hint={flags > 1 ? "repeated — under review" : undefined} icon={<AlertTriangle className="size-5" />} />
          </div>
          <ManifestList side="vendor" list={list.slice(0, 8)} orgId={v.id} />
        </div>
      )}
      {tab === "manifests" && <ManifestList side="vendor" list={list} orgId={v.id} />}
      {tab === "industries" && (
        <Card>
          <CardHeader title="Industries that designated you" sub="Only designated vendors may receive an industry's recyclables. The Commercial department maintains the list." />
          <Table>
            <thead><tr><Th>Industry</Th><Th>Sector</Th><Th>Contact</Th><Th className="text-right">Recyclables / mo</Th><Th className="text-right">Your manifests</Th></tr></thead>
            <tbody>{desig.map((i) => <tr key={i.id}><Td className="font-semibold">{i.name}</Td><Td>{i.sector}</Td><Td>{i.contact}</Td><Td className="text-right tnum">{num(i.monthlyRecyclableKg)} kg</Td><Td className="text-right tnum">{list.filter((m) => m.industryId === i.id).length}</Td></tr>)}</tbody>
          </Table>
        </Card>
      )}
      {tab === "licence" && <LicenceCard kindLabel="Waste vendor" licence={v.licence} fee={v.licenceFee ?? 15000000} canRenew={me.acc.role === "admin"} onRenew={() => { const r = renew(v.id); return r.ok ? { ok: true } : { ok: false, error: r.error }; }} extra={<div className="text-[12.5px] text-ink-2">Materials: {v.materials.join(", ")}{v.pspId && " · also a licensed PSP (same company profile)"}</div>} />}
      {tab === "team" && <TeamTab roles={["member", "admin"]} />}
    </>
  );
}

/* ── Industry ───────────────────────────────────────────────────────── */
export function IndustryPortal({ tab }: { tab: string }) {
  const me = usePartner()!;
  const d = useData();
  const wardMap = useWardMap();
  const ind = d.industries.find((x) => x.id === me.acc.orgId)!;
  const pay = useStore((s) => s.residentPay);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const list = useMemo(() => d.manifests.filter((m) => m.industryId === ind.id).slice().reverse(), [d.manifests, ind.id]);
  if (ind.status === "pending" || ind.status === "rejected") {
    return (
      <PendingState title="Enlistment request in review" rejected={ind.status === "rejected"} reason={ind.reason}
        steps={[
          { label: "Company details submitted", done: true, note: `${wardMap[ind.wardId]?.name} · ${fdate(ind.appliedAt)}` },
          { label: "Commercial department review — site visit and premises enumeration", done: false },
          { label: "PSP allocated and recyclables vendors designated", done: false },
          { label: "Monthly invoices issued; handovers recorded here", done: false },
        ]} />
    );
  }
  const prem = d.premises.find((p) => p.id === ind.premisesId);
  const bills = d.bills.filter((b) => b.premisesId === ind.premisesId).slice().reverse();
  const open = bills.filter((b) => b.status !== "paid");
  const due = open.reduce((a, b) => a + b.amount, 0);
  const fees = feeLines(due, d.settings, {});
  const psp = d.psps.find((p) => p.id === ind.pspId);
  const runs = d.runs.filter((r) => r.wardId === ind.wardId && r.category === "industrial" && r.status !== "scheduled").slice(-8).reverse();
  const pending = list.filter((m) => !m.industryConfirmed).length;
  return (
    <>
      {tab === "overview" && (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 xl:col-span-12 xl:grid-cols-4">
            <MiniStat accent label="Outstanding invoices" value={nairaK(due)} hint={`${open.length} open`} icon={<Receipt className="size-5" />} />
            <MiniStat label="Disposal PSP" value={<span className="text-[16px]">{psp?.name ?? "—"}</span>} icon={<Truck className="size-5" />} />
            <MiniStat label="Designated vendors" value={ind.vendorIds.length} icon={<Recycle className="size-5" />} />
            <MiniStat label="Handovers to confirm" value={pending} icon={<FileCheck2 className="size-5" />} />
          </div>
          <Card className="xl:col-span-5">
            <CardHeader title="Premises" sub="Your registered industrial premises" />
            <div className="space-y-1 px-5 pb-5 text-[13px]">
              <div className="font-mono text-[15px] font-bold">{prem?.pid ?? "—"}</div>
              <div>{prem?.address}</div>
              <div className="text-ink-3">{wardMap[ind.wardId]?.name} · {ind.sector} · ~{num(ind.monthlyRecyclableKg)} kg recyclables / month</div>
              {prem?.status === "unverified" && <Badge tone="warning">Awaiting sanitation verification</Badge>}
            </div>
          </Card>
          <Card className="xl:col-span-7">
            <CardHeader title="Recent disposal pickups" sub="Industrial runs in your ward — photo required at confirmation" />
            <Table>
              <thead><tr><Th>Date</Th><Th>Status</Th><Th className="text-right">Weight</Th></tr></thead>
              <tbody>{runs.map((r) => <tr key={r.id}><Td>{fdate(r.date)}</Td><Td><StatusBadge meta={RUN_STATUS} value={r.status} /></Td><Td className="text-right tnum">{num(r.weightKg)} kg</Td></tr>)}</tbody>
            </Table>
          </Card>
        </div>
      )}
      {tab === "manifests" && <ManifestList side="industry" list={list} orgId={ind.id} />}
      {tab === "bills" && (
        <Card>
          <CardHeader title="Invoices" sub="FR-062 · issued by the agency; payment goes to the agency and is settled to your PSP on the industrial split" right={open.length > 0 && <Button variant="primary" onClick={() => { const r = pay(ind.premisesId, "transfer"); setMsg(r.ok ? { ok: true, t: "Payment verified — invoices cleared." } : { ok: false, t: r.error }); }}>Pay {nairaK(due + fees.eCharge + fees.providerFee)}</Button>} />
          {open.length > 0 && <p className="mx-5 mb-3 text-[12px] text-ink-3">Includes e-service charge {nairaK(fees.eCharge)} and provider fee {nairaK(fees.providerFee)}, shown before payment.</p>}
          <div className="px-5"><Flash msg={msg} /></div>
          <Table>
            <thead><tr><Th>Period</Th><Th>Issued</Th><Th>Due</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
            <tbody>{bills.map((b) => <tr key={b.id}><Td>{b.period}</Td><Td>{fdate(b.issuedAt)}</Td><Td>{fdate(b.dueAt)}</Td><Td className="text-right tnum">{nairaK(b.amount)}</Td><Td><Badge tone={b.status === "paid" ? "good" : b.status === "overdue" ? "critical" : "warning"}>{b.status === "paid" ? `Paid ${fdate(b.paidAt, "d MMM")}` : b.status}</Badge></Td></tr>)}</tbody>
          </Table>
          {!bills.length && <Empty title="No invoices yet" sub="Invoices start once your ward is live and the premises is verified." />}
        </Card>
      )}
      {tab === "vendors" && (
        <Card>
          <CardHeader title="Designated vendors" sub="Only these vendors may take your recyclables. Ask the Commercial department to change the list." />
          <Table>
            <thead><tr><Th>Vendor</Th><Th>Materials</Th><Th>Licence</Th><Th className="text-right">Handovers</Th></tr></thead>
            <tbody>{ind.vendorIds.map((id) => { const v = d.vendors.find((x) => x.id === id)!; return <tr key={id}><Td className="font-semibold">{v.name}</Td><Td>{v.materials.join(", ")}</Td><Td><Badge tone={licenceState(v, ts(d.clock), d.settings) === "active" ? "good" : "warning"}>{licenceState(v, ts(d.clock), d.settings)}</Badge> <span className="text-[11px] text-ink-3">to {fdate(v.licence.expiresAt)}</span></Td><Td className="text-right tnum">{list.filter((m) => m.vendorId === id).length}</Td></tr>; })}</tbody>
          </Table>
          <p className="px-5 py-3 text-[12px] text-ink-3">Last manifest: {list[0] ? fdt(list[0].date) : "none"} · {CATEGORY_META.industrial.label} premises {prem?.pid}</p>
        </Card>
      )}
      {tab === "team" && <TeamTab roles={["member", "admin"]} />}
    </>
  );
}
