"use client";

import { Check, Plus, UserPlus, X } from "lucide-react";
import { addMonths, format, startOfMonth } from "date-fns";
import { useState } from "react";
import { Forbidden } from "@/components/guard";
import { Badge, Button, Card, CardHeader, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { CATEGORIES, CATEGORY_META, COMPLAINT_META, ROLE_META, ROLES } from "@/lib/catalog";
import { feeLines } from "@/lib/fees";
import { cx, fdate, fdt, nairaK } from "@/lib/format";
import { useData, useQueryParam } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { useMe, useStaffMap, useStore } from "@/lib/store";
import type { Category, ComplaintType, Role, Staff } from "@/lib/types";

type Tab = "tariffs" | "fees" | "sla" | "staff" | "history";

export default function SettingsPage() {
  const me = useMe()!;
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "tariffs";
  if (!can(me, "config.view")) return <Forbidden what="configuration" />;
  const admin = can(me, "settings.manage");
  return (
    <div className="rise">
      <PageHeader eyebrow="M16 · Administration & finance configuration" title="Configuration" sub="Tariffs and split rules are versioned with effective dates and need two approvers who are not the proposer. Every change is audit-logged." />
      <Card>
        <div className="px-5 pt-5">
          <Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "tariffs", label: "Tariffs & split rules" }, { value: "fees", label: "E-service charge & waivers" }, { value: "sla", label: "SLAs, timers & thresholds" }, ...(admin ? [{ value: "staff" as Tab, label: "Staff & roles" }] : []), { value: "history", label: "Change history" }]} />
        </div>
        <div className="mt-4 pb-4">
          {tab === "tariffs" && <Tariffs />}
          {tab === "fees" && <Fees />}
          {tab === "sla" && <Sla />}
          {tab === "staff" && admin && <StaffTab />}
          {tab === "history" && <History />}
        </div>
      </Card>
    </div>
  );
}

function Tariffs() {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const approve = useStore((s) => s.approveChange);
  const reject = useStore((s) => s.rejectChange);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [prop, setProp] = useState<"tariff" | "split" | null>(null);
  const act = (r: { ok: true } | { ok: false; error: string }, t: string) => setMsg(r.ok ? { ok: true, t } : { ok: false, t: r.error });
  const rows = [...d.tariffs.map((t) => ({ kind: "tariff" as const, ...t, value: `${nairaK(t.amount)} / unit / month` })), ...d.splits.map((s) => ({ kind: "split" as const, ...s, value: `${s.pspPct}% PSP · ${100 - s.pspPct}% agency` }))].sort((a, b) => (a.status === "pending" ? -1 : 1) - (b.status === "pending" ? -1 : 1) || CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
  return (
    <div className="px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[12.5px] text-ink-3">FR-051/056/160 · a change applies from its effective date and never alters bills already issued. Try it: propose as Finance Officer, approve as Finance Approver, then as the Executive (or the second approver in prototype controls).</p>
        {can(me, "tariff.propose") && (
          <div className="flex gap-2">
            <Button onClick={() => setProp("tariff")}><Plus className="size-4" /> Propose tariff</Button>
            <Button onClick={() => setProp("split")}><Plus className="size-4" /> Propose split</Button>
          </div>
        )}
      </div>
      {msg && <p className={cx("mb-3 rounded-xl px-3.5 py-2.5 text-[12.5px]", msg.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{msg.t}</p>}
      <Table>
        <thead><tr><Th>Rule</Th><Th>Category</Th><Th>Value</Th><Th>Effective from</Th><Th>Proposed</Th><Th>Approvals</Th><Th>Status</Th><Th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={cx(r.status === "pending" && "bg-gold-soft/50")}>
              <Td className="font-semibold">{r.kind === "tariff" ? "Tariff" : "Split rule"}</Td>
              <Td><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: CATEGORY_META[r.category].color }} />{CATEGORY_META[r.category].label}</span></Td>
              <Td className="tnum">{r.value}{r.note && <div className="max-w-64 text-[11px] text-ink-3">{r.note}</div>}</Td>
              <Td>{fdate(r.from)}</Td>
              <Td>{staffMap[r.proposedBy]?.name}<div className="text-[11px] text-ink-3">{fdate(r.proposedAt)}</div></Td>
              <Td>
                <div className="flex gap-1">{[0, 1].map((i) => <span key={i} className={cx("grid size-6 place-items-center rounded-full text-[10px] font-bold", r.approvals[i] ? "bg-brand text-on-brand" : "bg-surface-3 text-ink-3")} title={r.approvals[i] ? `${staffMap[r.approvals[i].by]?.name} · ${fdt(r.approvals[i].at)}` : "awaiting"}>{r.approvals[i] ? <Check className="size-3.5" /> : i + 1}</span>)}</div>
                <div className="text-[11px] text-ink-3">{r.approvals.map((a) => staffMap[a.by]?.name.split(" ")[0]).join(", ")}</div>
              </Td>
              <Td><Badge tone={r.status === "active" ? "good" : r.status === "pending" ? "warning" : "neutral"}>{r.status}</Badge></Td>
              <Td className="whitespace-nowrap">
                {r.status === "pending" && can(me, "tariff.approve") && (
                  <>
                    <Button size="sm" variant="primary" onClick={() => act(approve(r.kind, r.id), r.approvals.length ? "Second approval recorded — rule active from its effective date." : "First approval recorded — a second, different approver is required.")}>Approve</Button>{" "}
                    <Button size="sm" variant="ghost" onClick={() => act(reject(r.kind, r.id), "Rejected.")}><X className="size-3.5" /></Button>
                  </>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {prop && <ProposeDialog kind={prop} onClose={() => setProp(null)} />}
    </div>
  );
}

function ProposeDialog({ kind, onClose }: { kind: "tariff" | "split"; onClose: () => void }) {
  const d = useData();
  const pt = useStore((s) => s.proposeTariff);
  const psp = useStore((s) => s.proposeSplit);
  const [cat, setCat] = useState<Category>("residential");
  const [val, setVal] = useState(kind === "tariff" ? 2500 : 80);
  const [from, setFrom] = useState(format(startOfMonth(addMonths(new Date(d.clock), 1)), "yyyy-MM-dd"));
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  return (
    <Modal open onClose={onClose} title={kind === "tariff" ? "Propose tariff change" : "Propose split rule"}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Category"><Select value={cat} onChange={(e) => setCat(e.target.value as Category)} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_META[c].label }))} /></Field>
        <Field label={kind === "tariff" ? "Amount per unit / month (₦)" : "PSP share (%)"}><Input type="number" value={val} onChange={(e) => setVal(Number(e.target.value))} /></Field>
        <Field label="Effective from"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Justification"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {err && <p className="mt-3 rounded-xl bg-crit-soft px-3 py-2 text-[12.5px] text-crit">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { const r = kind === "tariff" ? pt(cat, val, `${from}T00:00:00`, note) : psp(cat, val, `${from}T00:00:00`, note); if (r.ok) onClose(); else setErr(r.error); }}>Submit for dual approval</Button>
      </div>
    </Modal>
  );
}

function Fees() {
  const me = useMe()!;
  const d = useData();
  const update = useStore((s) => s.updateSettings);
  const s = d.settings;
  const canEdit = can(me, "settings.manage") || can(me, "tariff.approve");
  const [rate, setRate] = useState(s.eChargeRate * 100);
  const [cap, setCap] = useState(s.eChargeCap / 100);
  const examples = [200000, 1000000, 50000000];
  return (
    <div className="grid gap-5 px-5 lg:grid-cols-2">
      <div>
        <div className="mb-3 text-[13px] font-bold">E-service charge (FR-070, OR-16/20)</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Rate (%)"><Input type="number" step="0.1" value={rate} disabled={!canEdit} onChange={(e) => setRate(Number(e.target.value))} /></Field>
          <Field label="Cap per transaction (₦)"><Input type="number" value={cap} disabled={!canEdit} onChange={(e) => setCap(Number(e.target.value))} /></Field>
        </div>
        <div className="mt-4 mb-2 text-[13px] font-bold">Waiver categories (FR-071 · approved by two Finance approvers)</div>
        <div className="space-y-2">
          <Checkbox label="Registered low-income households" checked={s.waivers.low_income} disabled={!canEdit} onChange={(e) => update({ waivers: { ...s.waivers, low_income: e.target.checked } }, `Low-income waiver ${e.target.checked ? "on" : "off"}`)} />
          <Checkbox label="Public institutions" checked={s.waivers.public_institution} disabled={!canEdit} onChange={(e) => update({ waivers: { ...s.waivers, public_institution: e.target.checked } }, `Public-institution waiver ${e.target.checked ? "on" : "off"}`)} />
        </div>
        {canEdit && <Button className="mt-4" variant="primary" onClick={() => update({ eChargeRate: rate / 100, eChargeCap: Math.round(cap * 100) }, `E-service charge ${rate}% capped at ₦${cap.toLocaleString()}`)}>Save charge</Button>}
        <p className="mt-3 text-[11.5px] text-ink-3">Provider fee: {(s.providerFeeRate * 100).toFixed(1)}% + {nairaK(s.providerFeeFlat)} (flat waived under ₦2,500), capped at {nairaK(s.providerFeeCap)} — passed to the payer and shown before payment.</p>
      </div>
      <div>
        <div className="mb-3 text-[13px] font-bold">What payers see (§1.15)</div>
        <Table>
          <thead><tr><Th>Bill</Th><Th className="text-right">E-service</Th><Th className="text-right">Provider fee</Th><Th className="text-right">Total charged</Th></tr></thead>
          <tbody>
            {examples.map((b) => { const f = feeLines(b, { ...s, eChargeRate: rate / 100, eChargeCap: cap * 100 }); return <tr key={b}><Td className="tnum">{nairaK(b)}</Td><Td className="text-right tnum">{nairaK(f.eCharge)}</Td><Td className="text-right tnum">{nairaK(f.providerFee)}</Td><Td className="text-right font-bold tnum">{nairaK(f.total)}</Td></tr>; })}
          </tbody>
        </Table>
      </div>
    </div>
  );
}

function Sla() {
  const me = useMe()!;
  const d = useData();
  const update = useStore((s) => s.updateSettings);
  const s = d.settings;
  const edit = can(me, "settings.manage");
  const [v, setV] = useState({ ...s });
  const num = (k: keyof typeof s, label: string, mult = 1, suffix = "") => (
    <Field label={label}><Input type="number" disabled={!edit} value={Number(v[k]) * mult} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) / mult })} />{suffix && <span className="mt-1 block text-[11px] text-ink-3">{suffix}</span>}</Field>
  );
  return (
    <div className="px-5">
      <div className="mb-2 text-[13px] font-bold">Complaint SLA timers (hours, FR-093)</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {(Object.keys(COMPLAINT_META) as ComplaintType[]).map((t) => (
          <Field key={t} label={COMPLAINT_META[t].label}><Input type="number" disabled={!edit} value={v.sla[t]} onChange={(e) => setV({ ...v, sla: { ...v.sla, [t]: Number(e.target.value) } })} /></Field>
        ))}
      </div>
      <div className="mt-5 mb-2 text-[13px] font-bold">Timers & thresholds (FR-162)</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {num("settlementEveryDays", "Settlement every (working days)")}
        {num("remitWindowDays", "Field remittance window (days)")}
        {num("remitBlockAfter", "Block after overdue batches")}
        {num("disputeWindowH", "Resident dispute window (h)")}
        {num("varianceThreshold", "Tonnage variance threshold (%)", 100)}
        {num("licenceGraceDays", "Licence grace period (days)")}
        {num("reverifyMonths", "Premises re-verification (months)")}
        {num("duplicateRadiusM", "Duplicate radius (m)")}
        {num("qrTokenMinutes", "QR token lifetime (min)")}
        {num("gateFee", "Dump-site gate fee (₦)", 0.01, "₦0 at launch; review after 6 months (OR-21)")}
        {num("targetMonthlyCollection", "Monthly collection target (₦)", 0.01)}
      </div>
      {edit ? <Button className="mt-5" variant="primary" onClick={() => update({ sla: v.sla, settlementEveryDays: v.settlementEveryDays, remitWindowDays: v.remitWindowDays, remitBlockAfter: v.remitBlockAfter, disputeWindowH: v.disputeWindowH, varianceThreshold: v.varianceThreshold, licenceGraceDays: v.licenceGraceDays, reverifyMonths: v.reverifyMonths, duplicateRadiusM: v.duplicateRadiusM, qrTokenMinutes: v.qrTokenMinutes, gateFee: v.gateFee, targetMonthlyCollection: v.targetMonthlyCollection }, "Updated SLA timers and thresholds")}>Save configuration</Button> : <p className="mt-4 text-[12px] text-ink-3">Read-only — the Super Admin manages timers.</p>}
    </div>
  );
}

function StaffTab() {
  const d = useData();
  const upsert = useStore((s) => s.upsertStaff);
  const [edit, setEdit] = useState<Staff | null>(null);
  const lgaName = Object.fromEntries(d.lgas.map((l) => [l.id, l.name]));
  return (
    <div className="px-5">
      <div className="mb-3 flex justify-end"><Button variant="primary" onClick={() => setEdit({ id: `st${Date.now().toString(36)}`, name: "", email: "", phone: "", role: "OPS_OFFICER", dept: "Operations", lgaIds: [], status: "active", trained: false })}><UserPlus className="size-4" /> Add staff</Button></div>
      <Table>
        <thead><tr><Th>Name</Th><Th>Role</Th><Th>Department</Th><Th>Ward scope</Th><Th>Trained (OR-17)</Th><Th>Status</Th><Th /></tr></thead>
        <tbody>
          {d.staff.map((s) => (
            <tr key={s.id}>
              <Td className="font-semibold">{s.name}<div className="text-[11px] font-normal text-ink-3">{s.email}</div></Td>
              <Td>{ROLE_META[s.role].label}</Td><Td>{s.dept}</Td>
              <Td className="max-w-56 text-ink-2">{s.lgaIds.length ? s.lgaIds.map((l) => lgaName[l]).join(", ") : "State-wide"}</Td>
              <Td>{s.trained ? <Badge tone="good">Yes</Badge> : <Badge tone="warning">Pending</Badge>}</Td>
              <Td><Badge tone={s.status === "active" ? "good" : "critical"}>{s.status}</Badge></Td>
              <Td><Button size="sm" onClick={() => setEdit(s)}>Edit</Button></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.name || "New staff"} wide>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Name"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Email"><Input value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Role"><Select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role, dept: ROLE_META[e.target.value as Role].dept })} options={ROLES.map((r) => ({ value: r, label: ROLE_META[r].label }))} /></Field>
            <Field label="Status"><Select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Staff["status"] })} options={[{ value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }]} /></Field>
          </div>
          {ROLE_META[edit.role].wardLimited && (
            <div className="mt-4">
              <div className="mb-2 text-[12.5px] font-semibold text-ink-2">Assigned LGAs (ward-limited role)</div>
              <div className="grid grid-cols-2 gap-1.5 md:grid-cols-4">{d.lgas.map((l) => <Checkbox key={l.id} label={l.name} checked={edit.lgaIds.includes(l.id)} onChange={(e) => setEdit({ ...edit, lgaIds: e.target.checked ? [...edit.lgaIds, l.id] : edit.lgaIds.filter((x) => x !== l.id) })} />)}</div>
            </div>
          )}
          <div className="mt-3"><Checkbox label="Completed system training" checked={edit.trained} onChange={(e) => setEdit({ ...edit, trained: e.target.checked })} /></div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" disabled={!edit.name || !edit.email} onClick={() => { upsert(edit); setEdit(null); }}>Save</Button></div>
        </Modal>
      )}
    </div>
  );
}

function History() {
  const d = useData();
  const staffMap = useStaffMap();
  return (
    <ul className="divide-y divide-line/70 px-5">
      {d.settings.history.map((h, i) => (
        <li key={i} className="flex items-center gap-3 py-2.5 text-[12.5px]"><span className="flex-1">{h.text}</span><span className="text-ink-3">{staffMap[h.by]?.name ?? h.by} · {fdt(h.at)}</span></li>
      ))}
    </ul>
  );
}
