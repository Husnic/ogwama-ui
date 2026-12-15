"use client";

import { AlertTriangle, CalendarClock, CheckCircle2, Clock, MapPin, Plus, Truck, Wallet } from "lucide-react";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { CATEGORY_META, COMPLAINT_META, COMPLAINT_STATUS, LATE_REASONS, RUN_STATUS } from "@/lib/catalog";
import { cx, fdate, fdt, kCompact, nairaK, num, pct } from "@/lib/format";
import { useData } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { activeAllocations, pspStats } from "@/lib/selectors";
import { usePartner, useStore, useWardMap } from "@/lib/store";
import type { PickupRun, Vehicle } from "@/lib/types";
import { StatusBadge } from "../panels";
import { Badge, Button, Card, CardHeader, Checkbox, Empty, Field, Input, Modal, Select, Table, Td, Textarea, Th } from "../ui";
import { WardMap } from "../ward-map";
import { MiniStat } from "../widgets";
import { Flash, LicenceCard, PendingState, TeamTab } from "./common";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const KG_PER = { residential: 26, commercial: 42, market: 140, institutional: 60, industrial: 900 } as const;

export function pspTabs(role: string, openDisputes: number) {
  if (role === "driver") return [{ value: "pickups", label: "Today's pickups" }];
  return [
    { value: "overview", label: "Overview" },
    { value: "pickups", label: "Pickups" },
    { value: "schedules", label: "Schedules" },
    { value: "fleet", label: "Fleet" },
    { value: "money", label: "Settlements" },
    { value: "disputes", label: "Disputes & complaints", count: openDisputes },
    { value: "licence", label: "Licence" },
    ...(role === "admin" ? [{ value: "team", label: "Team" }] : []),
  ];
}

export function PspPortal({ tab }: { tab: string }) {
  const me = usePartner()!;
  const d = useData();
  const psp = d.psps.find((p) => p.id === me.acc.orgId)!;
  if (psp.licence.status === "pending" || psp.licence.status === "rejected") {
    const a = psp.application;
    return (
      <PendingState
        title="Licence application in review"
        rejected={psp.licence.status === "rejected"}
        reason={a?.reason}
        steps={[
          { label: "Application and documents submitted", done: true, note: `${psp.docs.length} documents · ${fdate(a?.submittedAt)}` },
          { label: "Operations verification (documents, CAC/TCC, vehicle inspection, depot visit)", done: !!a?.verifiedAt, note: a?.verifiedAt ? `Verified ${fdate(a.verifiedAt)}` : "An officer will contact you to inspect vehicles" },
          { label: "Operations Director licence decision", done: a?.decision === "approved" },
          { label: "Pay annual licence fee — licence issued, wards allocated", done: false },
        ]}
      />
    );
  }
  const driver = me.acc.role === "driver";
  const t = driver ? "pickups" : tab;
  return (
    <>
      {psp.remittanceBlocked && !driver && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Field-collection remittances are overdue. New field batches and licence renewal are blocked until Finance confirms the agency share is remitted (FR-069).
        </div>
      )}
      {t === "overview" && <Overview />}
      {t === "pickups" && <Pickups />}
      {t === "schedules" && <Schedules />}
      {t === "fleet" && <Fleet />}
      {t === "money" && <Money />}
      {t === "disputes" && <Disputes />}
      {t === "licence" && <LicenceTab />}
      {t === "team" && <TeamTab roles={["member", "driver", "admin"]} />}
    </>
  );
}

function useMine() {
  const me = usePartner()!;
  const d = useData();
  return useMemo(() => {
    const id = me.acc.orgId;
    const act = [...activeAllocations(d).values()].filter((a) => a.pspId === id);
    const wards = new Set(act.map((a) => a.wardId));
    return { id, act, wards, lgas: [...new Set(d.wards.filter((w) => wards.has(w.id)).map((w) => w.lgaId))] };
  }, [me, d]);
}

function Overview() {
  const d = useData();
  const { id, act, wards, lgas } = useMine();
  const wardMap = useWardMap();
  const now = ts(d.clock);
  const st = pspStats(d, { from: new Date(now - 30 * 864e5), to: new Date(now) })[id];
  const today = format(new Date(now), "yyyy-MM-dd");
  const runs = d.runs.filter((r) => r.pspId === id && r.date === today);
  const colors = Object.fromEntries(d.wards.map((w) => [w.id, wards.has(w.id) ? "#f5c518" : "#f1ebe1"]));
  const premises = d.premises.filter((p) => wards.has(p.wardId) && p.status !== "inactive").length;
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="grid grid-cols-2 gap-3 xl:col-span-12 xl:grid-cols-4">
        <MiniStat accent label="Scorecard (30 days)" value={st?.score ?? 0} hint="of 100" icon={<CheckCircle2 className="size-5" />} />
        <MiniStat label="On-time pickups" value={pct(st?.onTimePct ?? 0)} hint={`${st?.missed ?? 0} missed`} icon={<Clock className="size-5" />} />
        <MiniStat label="Wards served" value={wards.size} hint={`${num(premises)} premises`} icon={<MapPin className="size-5" />} />
        <MiniStat label="Your share, 30 days" value={kCompact(st?.pspShare ?? 0)} hint={`${kCompact(st?.pending ?? 0)} next settlement`} icon={<Wallet className="size-5" />} />
      </div>
      <Card className="overflow-hidden xl:col-span-7">
        <CardHeader title="Your service area" sub={`${act.length} ward × category allocations · one PSP per ward per category`} />
        <div className="p-4 pt-3"><WardMap compact colors={colors} focusLgas={lgas.length ? lgas : null} height={380} /></div>
      </Card>
      <Card className="xl:col-span-5">
        <CardHeader title="Today" sub={format(new Date(now), "EEEE d MMMM")} />
        <ul className="divide-y divide-line/70 px-5 pb-4">
          {runs.length === 0 && <li className="py-8 text-center text-[13px] text-ink-3">No pickups scheduled today.</li>}
          {runs.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-[13px]">
              <span className="size-2 shrink-0 rounded-full" style={{ background: CATEGORY_META[r.category].color }} />
              <span className="flex-1"><b>{wardMap[r.wardId]?.name}</b> · {CATEGORY_META[r.category].label} · {r.window[0]}:00–{r.window[1]}:00</span>
              <StatusBadge meta={RUN_STATUS} value={r.status} />
            </li>
          ))}
        </ul>
        <div className="mx-5 mb-5 grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-center text-[12px]">
          <div><div className="text-[18px] font-bold">{pct(st?.confirmRate ?? 0)}</div>resident confirmations</div>
          <div><div className="text-[18px] font-bold">{st?.complaints ?? 0}</div>complaints</div>
          <div><div className={cx("text-[18px] font-bold", Math.abs(st?.variance ?? 0) > d.settings.varianceThreshold && "text-crit")}>{pct(Math.abs(st?.variance ?? 0))}</div>tonnage variance</div>
        </div>
      </Card>
    </div>
  );
}

function Pickups() {
  const me = usePartner()!;
  const d = useData();
  const { id } = useMine();
  const wardMap = useWardMap();
  const [open, setOpen] = useState<PickupRun | null>(null);
  const now = new Date(ts(d.clock));
  const today = format(now, "yyyy-MM-dd");
  const myVehicles = d.vehicles.filter((v) => v.pspId === id && v.driver === me.acc.name).map((v) => v.id);
  const mine = (r: PickupRun) => r.pspId === id && (me.acc.role !== "driver" || !myVehicles.length || myVehicles.includes(r.vehicleId));
  const todays = d.runs.filter((r) => mine(r) && r.date === today);
  const recent = d.runs.filter((r) => mine(r) && r.date < today && r.status !== "scheduled").slice(-25).reverse();
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Today's route" sub="Driver app (FR-071/072): confirm each ward run with served count and weight. Outside the window needs a reason code." />
        <div className="grid gap-3 px-5 pb-5 md:grid-cols-2 xl:grid-cols-3">
          {todays.length === 0 && <div className="md:col-span-3"><Empty title="No runs today" sub="Runs are created at midnight from your published schedules." /></div>}
          {todays.map((r) => {
            const v = d.vehicles.find((x) => x.id === r.vehicleId);
            return (
              <div key={r.id} className="rounded-2xl border border-line p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[15px] font-bold">{wardMap[r.wardId]?.name}</div>
                    <div className="text-[12px] text-ink-3">{CATEGORY_META[r.category].label} · {num(r.scheduled)} premises · {v?.plate ?? "no vehicle"}</div>
                  </div>
                  <StatusBadge meta={RUN_STATUS} value={r.status} />
                </div>
                <div className="mt-3 flex items-center justify-between text-[12.5px]">
                  <span className="inline-flex items-center gap-1.5 text-ink-2"><Clock className="size-3.5" /> {r.window[0]}:00 – {r.window[1]}:00</span>
                  {r.status === "scheduled" ? <Button size="sm" variant="primary" onClick={() => setOpen(r)}>Confirm pickup</Button> : <span className="text-ink-3">{r.served}/{r.scheduled} · {num(r.weightKg)} kg</span>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <Card>
        <CardHeader title="Recent runs" sub="Records are kept and cannot be edited, only annotated (FR-077)" />
        <Table>
          <thead><tr><Th>Date</Th><Th>Ward</Th><Th>Category</Th><Th>Status</Th><Th className="text-right">Served</Th><Th className="text-right">Weight</Th><Th className="text-right">Resident confirmed</Th><Th>Reason</Th></tr></thead>
          <tbody>
            {recent.map((r) => (
              <tr key={r.id}><Td>{fdate(r.date)}</Td><Td>{wardMap[r.wardId]?.name}</Td><Td>{CATEGORY_META[r.category].label}</Td><Td><StatusBadge meta={RUN_STATUS} value={r.status} /></Td><Td className="text-right tnum">{r.served}/{r.scheduled}</Td><Td className="text-right tnum">{num(r.weightKg)} kg</Td><Td className="text-right tnum">{r.residentConfirmed}</Td><Td className="text-ink-3">{r.reasonCode ?? "—"}</Td></tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {open && <ConfirmRun run={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ConfirmRun({ run, onClose }: { run: PickupRun; onClose: () => void }) {
  const d = useData();
  const confirm = useStore((s) => s.confirmRun);
  const wardMap = useWardMap();
  const now = new Date(ts(d.clock));
  const h = now.getHours() + now.getMinutes() / 60;
  const outside = h < run.window[0] || h > run.window[1];
  const photoReq = run.category === "industrial" || run.category === "market";
  const [served, setServed] = useState(run.scheduled);
  const [kg, setKg] = useState(run.scheduled * KG_PER[run.category]);
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal open onClose={onClose} title={`Confirm pickup · ${wardMap[run.wardId]?.name}`}>
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-surface-2 p-3 text-[12.5px]">
        <div><span className="text-ink-3">Window</span><div className="font-semibold">{run.window[0]}:00 – {run.window[1]}:00</div></div>
        <div><span className="text-ink-3">GPS / time</span><div className="font-semibold">{format(now, "HH:mm")} · fix ±6 m</div></div>
      </div>
      {outside && <p className="mb-3 rounded-xl bg-warn-soft px-3 py-2 text-[12.5px] text-warn">It’s outside the scheduled window — a reason code is required and the run is recorded as late.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Premises served (of ${run.scheduled})`}><Input type="number" value={served} onChange={(e) => setServed(Number(e.target.value))} /></Field>
        <Field label="Weight (kg, optional)"><Input type="number" value={kg} onChange={(e) => setKg(Number(e.target.value))} /></Field>
        {outside && <Field label="Reason code" className="sm:col-span-2"><Select value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: "", label: "Choose…" }, ...LATE_REASONS.map((r) => ({ value: r, label: r }))]} /></Field>}
        <div className="sm:col-span-2"><Checkbox label={`Photo attached${photoReq ? " (required for markets & industries)" : ""}`} checked={photo} onChange={(e) => setPhoto(e.target.checked)} /></div>
      </div>
      {err && <p className="mt-3 text-[12.5px] font-medium text-crit">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { if (photoReq && !photo) return setErr("Attach a photo for this pickup."); const r = confirm(run.id, served, kg, reason || undefined); if (r.ok) onClose(); else setErr(r.error); }}>Confirm pickup</Button>
      </div>
    </Modal>
  );
}

function Schedules() {
  const { act } = useMine();
  const wardMap = useWardMap();
  const publish = useStore((s) => s.publishSchedule);
  const [edit, setEdit] = useState<string | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [win, setWin] = useState<[number, number]>([6, 10]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const rows = act.filter((a) => a.category !== "institutional").sort((a, b) => (wardMap[a.wardId]?.name ?? "").localeCompare(wardMap[b.wardId]?.name ?? ""));
  return (
    <Card>
      <CardHeader title="Published pickup schedules" sub="FR-070 · residents see these on their QR page and in reminders. Changes apply from tomorrow's runs." />
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Ward</Th><Th>Category</Th><Th>Days</Th><Th>Window</Th><Th /></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <Td className="font-semibold">{wardMap[a.wardId]?.name}</Td><Td>{CATEGORY_META[a.category].label}</Td>
              <Td><div className="flex gap-1">{DAYS.map((x, i) => <span key={x} className={cx("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", a.days.includes(i) ? "bg-brand text-on-brand" : "bg-surface-2 text-ink-3")}>{x}</span>)}</div></Td>
              <Td className="tnum">{a.window[0]}:00 – {a.window[1]}:00</Td>
              <Td><Button size="sm" onClick={() => { setEdit(a.id); setDays(a.days); setWin(a.window); }}>Edit</Button></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title="Edit schedule">
          <Field label="Pickup days"><div className="flex flex-wrap gap-1.5">{DAYS.map((x, i) => <button key={x} type="button" onClick={() => setDays(days.includes(i) ? days.filter((y) => y !== i) : [...days, i])} className={cx("rounded-full px-3 py-1 text-[12.5px] font-semibold ring-1 ring-inset", days.includes(i) ? "bg-brand text-on-brand ring-brand" : "ring-line-strong text-ink-2")}>{x}</button>)}</div></Field>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="From"><Select value={String(win[0])} onChange={(e) => setWin([Number(e.target.value), win[1]])} options={Array.from({ length: 16 }, (_, i) => ({ value: String(i + 5), label: `${i + 5}:00` }))} /></Field>
            <Field label="To"><Select value={String(win[1])} onChange={(e) => setWin([win[0], Number(e.target.value)])} options={Array.from({ length: 16 }, (_, i) => ({ value: String(i + 6), label: `${i + 6}:00` }))} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => { const r = publish(edit, days, win); setMsg(r.ok ? { ok: true, t: "Schedule published — residents will be notified." } : { ok: false, t: r.error }); if (r.ok) setEdit(null); }}>Publish</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function Fleet() {
  const d = useData();
  const { id } = useMine();
  const add = useStore((s) => s.addVehicle);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ plate: "", type: "Compactor" as Vehicle["type"], capacityT: 8, chassis: "", driver: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const vs = d.vehicles.filter((v) => v.pspId === id);
  return (
    <Card>
      <CardHeader title="Vehicle registry" sub="FR-011 · gate tags are issued per vehicle; a vehicle can't be registered to two PSPs. New vehicles need an Operations inspection." right={<Button variant="primary" size="sm" onClick={() => setOpen(true)}><Plus className="size-3.5" /> Register vehicle</Button>} />
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Plate</Th><Th>Type</Th><Th className="text-right">Capacity</Th><Th>Chassis</Th><Th>Driver</Th><Th>Gate tag</Th><Th>Inspection</Th></tr></thead>
        <tbody>
          {vs.map((v) => (
            <tr key={v.id}><Td className="font-mono font-semibold">{v.plate}</Td><Td>{v.type}</Td><Td className="text-right tnum">{v.capacityT}t</Td><Td className="font-mono text-[12px]">{v.chassis}</Td><Td>{v.driver}</Td><Td className="font-mono text-[12px]">{v.tag}</Td><Td><Badge tone={v.inspection === "passed" ? "good" : v.inspection === "due" ? "warning" : "critical"}>{v.inspection}</Badge></Td></tr>
          ))}
        </tbody>
      </Table>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="Register vehicle">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Plate number"><Input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} placeholder="ABK-123XY" /></Field>
            <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Vehicle["type"] })} options={["Compactor", "Tipper", "Open truck", "Roll-on/off", "Tricycle"].map((x) => ({ value: x, label: x }))} /></Field>
            <Field label="Capacity (t)"><Input type="number" value={f.capacityT} onChange={(e) => setF({ ...f, capacityT: Number(e.target.value) })} /></Field>
            <Field label="Chassis number"><Input value={f.chassis} onChange={(e) => setF({ ...f, chassis: e.target.value })} /></Field>
            <Field label="Driver" className="sm:col-span-2"><Input value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })} /></Field>
            <p className="text-[12px] text-ink-3 sm:col-span-2">Upload proof of ownership and photos in the mobile app. The vehicle can enter dump sites once inspection passes.</p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { const r = add(id, f); if (r.ok) { setOpen(false); setMsg({ ok: true, t: `${f.plate.toUpperCase()} registered — inspection booked with Operations.` }); } else setMsg({ ok: false, t: r.error }); }}>Register</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function Money() {
  const d = useData();
  const { id } = useMine();
  const sts = d.settlements.filter((s) => s.pspId === id).slice().reverse();
  const unsettled = d.payments.filter((p) => p.pspId === id && p.status === "verified" && !p.settlementId && !p.channel.startsWith("field"));
  const batches = d.batches.filter((b) => b.pspId === id).slice(-10).reverse();
  const now = ts(d.clock);
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="grid grid-cols-2 gap-3 xl:col-span-12 xl:grid-cols-4">
        <MiniStat accent label="Next settlement" value={kCompact(unsettled.reduce((a, p) => a + p.pspShare, 0))} hint={`${num(unsettled.length)} payments`} icon={<Wallet className="size-5" />} />
        <MiniStat label="Settled, last 30 days" value={kCompact(sts.filter((s) => ts(s.date) > now - 30 * 864e5).reduce((a, s) => a + s.amount, 0))} icon={<CheckCircle2 className="size-5" />} />
        <MiniStat label="Settlement runs" value={sts.length} hint={`every ${d.settings.settlementEveryDays} days`} icon={<CalendarClock className="size-5" />} />
        <MiniStat label="Field batches open" value={batches.filter((b) => !b.remittedAt).length} icon={<Truck className="size-5" />} />
      </div>
      <Card className="xl:col-span-7">
        <CardHeader title="Settlement statements" sub="Paid automatically to your sub-account on the published calendar — no claims needed (FR-055)" />
        <Table>
          <thead><tr><Th>Statement</Th><Th>Period</Th><Th className="text-right">Payments</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
          <tbody>{sts.slice(0, 30).map((s) => <tr key={s.id}><Td className="font-mono text-[12.5px] font-semibold">{s.no}</Td><Td>{fdate(s.periodFrom, "d MMM")} – {fdate(s.periodTo, "d MMM")}</Td><Td className="text-right tnum">{num(s.count)}</Td><Td className="text-right tnum font-semibold">{nairaK(s.amount)}</Td><Td><Badge tone={s.status === "paid" ? "good" : "info"}>{s.status === "paid" ? `Paid ${fdate(s.paidAt, "d MMM")}` : `Due ${fdate(s.date, "d MMM")}`}</Badge></Td></tr>)}</tbody>
        </Table>
      </Card>
      <Card className="xl:col-span-5">
        <CardHeader title="Field-collection remittances" sub={`Agency share due within ${d.settings.remitWindowDays} working days (FR-067)`} />
        <Table>
          <thead><tr><Th>Batch</Th><Th className="text-right">Agency due</Th><Th>Status</Th></tr></thead>
          <tbody>{batches.map((b) => <tr key={b.id}><Td className="font-mono text-[12px]">{b.no}</Td><Td className="text-right tnum">{nairaK(b.agencyDue)}</Td><Td>{b.remittedAt ? <Badge tone="good">Remitted</Badge> : ts(b.remitDueAt) < now ? <Badge tone="critical">Overdue</Badge> : <Badge tone="warning">Due {fdate(b.remitDueAt, "d MMM")}</Badge>}</Td></tr>)}</tbody>
        </Table>
      </Card>
    </div>
  );
}

function Disputes() {
  const d = useData();
  const { id } = useMine();
  const wardMap = useWardMap();
  const respond = useStore((s) => s.respondDispute);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const ds = d.disputes.filter((x) => x.pspId === id).slice().reverse().slice(0, 40);
  const cs = d.complaints.filter((c) => c.pspId === id).slice().reverse().slice(0, 30);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader title="Disputed pickups" sub="FR-074 · residents disputed a pickup you confirmed. Upload your evidence; Operations decides." />
        <div className="px-5"><Flash msg={msg} /></div>
        <ul className="divide-y divide-line/70 px-5 pb-4">
          {ds.map((x) => (
            <li key={x.id} className="py-3 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                <div><b>{wardMap[x.wardId]?.name}</b> · {fdt(x.raisedAt)}<div className="text-ink-2">“{x.reason}”</div></div>
                <Badge tone={x.status === "open" ? "warning" : x.status === "upheld" ? "critical" : "good"}>{x.status === "open" ? "Open" : x.status === "upheld" ? "Upheld vs you" : "Rejected"}</Badge>
              </div>
              {x.pspEvidence ? <div className="mt-1.5 rounded-xl bg-surface-2 px-3 py-2 text-[12px] text-ink-2">Your evidence: {x.pspEvidence.text}</div> : x.status === "open" && <Button size="sm" className="mt-2" onClick={() => { setOpen(x.id); setText(""); }}>Submit evidence</Button>}
              {x.decision && <div className="mt-1 text-[12px] text-ink-3">Decision: {x.decision}</div>}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Complaints about your service" sub="Routed by Operations; affects your complaint rate" />
        <ul className="divide-y divide-line/70 px-5 pb-4">
          {cs.map((c) => (
            <li key={c.id} className="flex items-start gap-3 py-3 text-[13px]">
              <div className="flex-1"><b>{COMPLAINT_META[c.type].label}</b> · {wardMap[c.wardId]?.name}<div className="text-[12px] text-ink-3">{c.ref} · {fdt(c.at)}</div></div>
              <StatusBadge meta={COMPLAINT_STATUS} value={c.status} />
            </li>
          ))}
        </ul>
      </Card>
      {open && (
        <Modal open onClose={() => setOpen(null)} title="Submit dispute evidence">
          <Field label="What happened?"><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Driver GPS shows truck on the street 07:42; photo of cleared bins attached." /></Field>
          <p className="mt-2 text-[12px] text-ink-3">Driver GPS trace and the pickup photo are attached automatically.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => { const r = respond(open, text); setMsg(r.ok ? { ok: true, t: "Evidence submitted to Operations." } : { ok: false, t: r.error }); if (r.ok) setOpen(null); }}>Submit</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function LicenceTab() {
  const me = usePartner()!;
  const d = useData();
  const psp = d.psps.find((p) => p.id === me.acc.orgId)!;
  const renew = useStore((s) => s.pspRenew);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <LicenceCard kindLabel="PSP" licence={psp.licence} fee={psp.licence.fee} canRenew={me.acc.role === "admin"} onRenew={() => { const r = renew(psp.id); return r.ok ? { ok: true } : { ok: false, error: r.error }; }}
        extra={psp.vendorLicence && <div className="rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">Also holds vendor licence <b className="font-mono">{psp.vendorLicence.no}</b> (to {fdate(psp.vendorLicence.expiresAt)}) on the same company profile.</div>} />
      <Card>
        <CardHeader title="Company profile & documents" sub="Changes to bank details go through Finance verification" />
        <div className="grid gap-x-6 px-5 pb-5 text-[13px] sm:grid-cols-2">
          {[["CAC", psp.cac], ["TIN", psp.tin], ["Address", psp.address], ["Settlement bank", `${psp.bank.name} · ${psp.bank.account}`], ["Capacity", `${num(psp.capacity)} premises`], ["Receipt series", `${psp.receiptSeries.prefix}-${psp.receiptSeries.from}…${psp.receiptSeries.to}`]].map(([k, v]) => <div key={k} className="border-b border-line py-2"><div className="text-[11.5px] text-ink-3">{k}</div><div className="font-medium">{v}</div></div>)}
        </div>
        <ul className="px-5 pb-5 text-[13px]">{psp.docs.map((x) => <li key={x.type} className="flex items-center justify-between border-b border-line py-2"><span>{x.label}</span><Badge tone={x.status === "verified" ? "good" : x.status === "missing" ? "critical" : "warning"}>{x.status}</Badge></li>)}</ul>
      </Card>
    </div>
  );
}
