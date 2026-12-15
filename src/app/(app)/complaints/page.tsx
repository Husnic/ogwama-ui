"use client";

import { Clock, Inbox, MessageSquarePlus, ShieldAlert, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { RankBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, CardHeader, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { MiniStat } from "@/components/widgets";
import { COMPLAINT_CHANNEL, COMPLAINT_META, COMPLAINT_STATUS, SERIES } from "@/lib/catalog";
import { cx, fdt, num, pct } from "@/lib/format";
import { useData, useQueryParam, useScope } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { useLgaMap, useMe, usePspMap, useStaffMap, useStore, useWardMap } from "@/lib/store";
import type { ComplaintChannel, ComplaintStatus, ComplaintType } from "@/lib/types";

export default function ComplaintsPage() {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const [idQ, setIdQ] = useQueryParam("id");
  const [viewQ, setViewQ] = useQueryParam("view");
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const staffMap = useStaffMap();
  const [type, setType] = useState("");
  const [dept, setDept] = useState("");
  const [logOpen, setLogOpen] = useState(false);
  const view = viewQ || "open";
  const now = ts(d.clock);
  const mine = useMemo(() => d.complaints.filter((c) => !scope || scope.has(c.wardId)), [d.complaints, scope]);
  const rows = useMemo(
    () =>
      mine
        .filter((c) => (view === "open" ? c.status !== "resolved" && c.status !== "closed" : view === "breached" ? c.escalated && c.status !== "closed" : true))
        .filter((c) => (!type || c.type === type) && (!dept || c.dept === dept))
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 120),
    [mine, view, type, dept],
  );
  const month = mine.filter((c) => ts(c.at) > now - 30 * 864e5);
  const closed30 = month.filter((c) => c.resolvedAt);
  const inSla = closed30.filter((c) => ts(c.resolvedAt!) <= ts(c.dueAt)).length;
  const avgH = closed30.length ? closed30.reduce((a, c) => a + (ts(c.resolvedAt!) - ts(c.at)) / 36e5, 0) / closed30.length : 0;
  const byChannel = Object.entries(COMPLAINT_CHANNEL).map(([k, v]) => ({ id: k, label: v, value: month.filter((c) => c.channel === k).length })).sort((a, b) => b.value - a.value);
  const sel = d.complaints.find((c) => c.id === idQ);
  if (!can(me, "complaints.view")) return <Forbidden what="complaints" />;

  return (
    <div className="rise">
      <PageHeader
        eyebrow="M09 · Complaints & service requests"
        title="Complaints"
        sub="Multi-channel intake, auto-routed to the owning department by ward and type, with SLA timers and escalation."
        right={can(me, "complaints.handle") && <Button variant="primary" onClick={() => setLogOpen(true)}><MessageSquarePlus className="size-4" /> Log complaint</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Open now" value={mine.filter((c) => c.status !== "resolved" && c.status !== "closed").length} icon={<Inbox className="size-5" />} onClick={() => setViewQ("open")} />
        <MiniStat label="Past SLA (escalated)" value={mine.filter((c) => c.escalated && c.status !== "closed" && c.status !== "resolved").length} icon={<ShieldAlert className="size-5" />} onClick={() => setViewQ("breached")} active={view === "breached"} />
        <MiniStat label="Closed within SLA · 30d" value={pct(closed30.length ? inSla / closed30.length : 0)} icon={<Timer className="size-5" />} hint="target 90%" />
        <MiniStat label="Avg. time to resolve" value={`${avgH.toFixed(0)}h`} icon={<Clock className="size-5" />} hint={`${num(month.length)} received · 30d`} />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <div className="flex flex-wrap items-center gap-2 px-5 pt-5">
            <Select className="h-9 w-40 rounded-full" value={view} onChange={(e) => setViewQ(e.target.value)} options={[{ value: "open", label: "Open" }, { value: "breached", label: "Escalated" }, { value: "all", label: "All (latest 300)" }]} />
            <Select className="h-9 w-44 rounded-full" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: "", label: "All types" }, ...Object.entries(COMPLAINT_META).map(([k, v]) => ({ value: k, label: v.label }))]} />
            <Select className="h-9 w-44 rounded-full" value={dept} onChange={(e) => setDept(e.target.value)} options={[{ value: "", label: "All departments" }, ...["Operations", "Sanitation", "Enforcement", "Commercial", "Finance"].map((x) => ({ value: x, label: x }))]} />
          </div>
          <Table className="mt-4">
            <thead><tr><Th>Ref</Th><Th>Type</Th><Th>Ward</Th><Th>Channel</Th><Th>Owner</Th><Th>SLA</Th><Th>Status</Th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const left = (ts(c.dueAt) - now) / 36e5;
                const open = c.status !== "resolved" && c.status !== "closed";
                return (
                  <tr key={c.id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setIdQ(c.id)}>
                    <Td><div className="font-mono text-[12px] font-semibold">{c.ref}</div><div className="text-[11px] text-ink-3">{fdt(c.at)}</div></Td>
                    <Td>{COMPLAINT_META[c.type].label}<div className="max-w-56 truncate text-[11.5px] text-ink-3">{c.anonymous ? "Anonymous · " : ""}{c.text}</div></Td>
                    <Td>{wardMap[c.wardId]?.name}<div className="text-[11px] text-ink-3">{lgaMap[wardMap[c.wardId]?.lgaId]?.name}</div></Td>
                    <Td className="text-ink-2">{COMPLAINT_CHANNEL[c.channel]}</Td>
                    <Td>{c.ownerId ? staffMap[c.ownerId]?.name : <span className="text-ink-3">{c.dept}</span>}</Td>
                    <Td>{open ? <span className={cx("text-[12px] font-semibold tnum", left < 0 ? "text-crit" : left < 6 ? "text-sun" : "text-ink-2")}>{left < 0 ? `${Math.abs(left).toFixed(0)}h over` : `${left.toFixed(0)}h left`}</span> : <span className="text-[12px] text-ink-3">{c.resolvedAt && ts(c.resolvedAt) <= ts(c.dueAt) ? "met" : "missed"}</span>}</Td>
                    <Td><StatusBadge meta={COMPLAINT_STATUS} value={c.status} />{c.escalated && open && <Badge tone="critical" className="ml-1">escalated</Badge>}</Td>
                  </tr>
                );
              })}
              {!rows.length && <tr><Td colSpan={7} className="py-10 text-center text-ink-3">No complaints match.</Td></tr>}
            </tbody>
          </Table>
        </Card>
        <div className="flex flex-col gap-5 xl:col-span-4">
          <Card className="overflow-hidden">
            <CardHeader title="Open complaints map" sub="Red dots are unresolved" />
            <div className="p-4 pt-3"><WardMap compact colors={Object.fromEntries(d.wards.map((w) => [w.id, "#f1ebe1"]))} dots={mine.filter((c) => c.status !== "resolved" && c.status !== "closed").map((c) => ({ id: c.id, xy: c.xy, color: c.escalated ? "#d0452f" : "#ef6a10", r: 3.2, title: c.ref }))} focusLgas={scope ? [...new Set([...scope].map((w) => wardMap[w]?.lgaId))] : null} height={300} /></div>
          </Card>
          <Card>
            <CardHeader title="Intake by channel" sub="Last 30 days (FR-090)" />
            <div className="px-3 pb-3"><RankBars data={byChannel} fmt={num} color={SERIES[1]} labelWidth={110} /></div>
          </Card>
        </div>
      </div>
      {sel && <ComplaintDialog id={sel.id} onClose={() => setIdQ(null)} />}
      {logOpen && <LogDialog onClose={() => setLogOpen(false)} />}
    </div>
  );
}

function ComplaintDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const wardMap = useWardMap();
  const pspMap = usePspMap();
  const assign = useStore((s) => s.assignComplaint);
  const setStatus = useStore((s) => s.setComplaintStatus);
  const c = d.complaints.find((x) => x.id === id)!;
  const [note, setNote] = useState("");
  const owners = d.staff.filter((s) => s.dept === c.dept && (!s.lgaIds.length || s.lgaIds.includes(wardMap[c.wardId]?.lgaId)));
  const open = c.status !== "resolved" && c.status !== "closed";
  const next: Partial<Record<ComplaintStatus, ComplaintStatus>> = { new: "in_progress", assigned: "in_progress", in_progress: "resolved", resolved: "closed" };
  return (
    <Modal open onClose={onClose} title={`${c.ref} · ${COMPLAINT_META[c.type].label}`} wide>
      <div className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="rounded-2xl bg-surface-2 p-3.5 text-[13.5px]">“{c.text}”</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
            <div><span className="text-ink-3">Ward</span><div className="font-semibold">{wardMap[c.wardId]?.name}</div></div>
            <div><span className="text-ink-3">Channel</span><div className="font-semibold">{COMPLAINT_CHANNEL[c.channel]}</div></div>
            <div><span className="text-ink-3">Routed to</span><div className="font-semibold">{c.dept}</div></div>
            <div><span className="text-ink-3">SLA due</span><div className="font-semibold">{fdt(c.dueAt)}</div></div>
            {c.pspId && <div><span className="text-ink-3">PSP</span><div className="font-semibold">{pspMap[c.pspId]?.name}</div></div>}
            {c.premisesId && <div><span className="text-ink-3">Premises</span><div className="font-mono font-semibold">{d.premises.find((p) => p.id === c.premisesId)?.pid}</div></div>}
          </div>
          {open && can(me, "complaints.handle") && (
            <div className="mt-4 space-y-3 border-t border-line pt-4">
              <Field label="Assign owner"><Select value={c.ownerId ?? ""} onChange={(e) => assign(c.id, e.target.value)} options={[{ value: "", label: "— choose —" }, ...owners.map((o) => ({ value: o.id, label: o.name }))]} /></Field>
              <Field label="Update note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Visible in the complainant’s status updates (FR-094)" /></Field>
              <div className="flex gap-2">
                {next[c.status] && <Button variant="primary" onClick={() => { setStatus(c.id, next[c.status]!, note); setNote(""); }}>Mark {next[c.status]!.replace("_", " ")}</Button>}
              </div>
            </div>
          )}
          {c.status === "resolved" && can(me, "complaints.handle") && <Button className="mt-4" onClick={() => setStatus(c.id, "closed", "Closed after complainant confirmation")}>Close</Button>}
        </div>
        <div>
          <div className="mb-2 text-[12.5px] font-semibold text-ink-2">Timeline</div>
          <ol className="relative space-y-3 border-l border-line pl-4">
            {c.history.map((h, i) => (
              <li key={i} className="text-[12.5px]">
                <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-brand" />
                <div className="text-ink">{h.text}</div>
                <div className="text-[11px] text-ink-3">{fdt(h.at)} · {staffMap[h.by]?.name ?? (h.by === "system" ? "System" : h.by)}</div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

function LogDialog({ onClose }: { onClose: () => void }) {
  const d = useData();
  const { scope } = useScope();
  const log = useStore((s) => s.logComplaint);
  const lgaMap = useLgaMap();
  const wards = d.wards.filter((w) => !scope || scope.has(w.id));
  const [f, setF] = useState({ type: "missed_pickup" as ComplaintType, channel: "call_centre" as ComplaintChannel, wardId: wards[0]?.id, pid: "", text: "", anonymous: false });
  const prem = d.premises.find((p) => p.pid.toLowerCase() === f.pid.trim().toLowerCase());
  return (
    <Modal open onClose={onClose} title="Log complaint">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ComplaintType })} options={Object.entries(COMPLAINT_META).map(([k, v]) => ({ value: k, label: `${v.label} → ${v.dept} (${v.sla}h)` }))} /></Field>
        <Field label="Channel"><Select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as ComplaintChannel })} options={Object.entries(COMPLAINT_CHANNEL).map(([k, v]) => ({ value: k, label: v }))} /></Field>
        <Field label="Ward"><Select value={f.wardId} onChange={(e) => setF({ ...f, wardId: e.target.value })} options={wards.map((w) => ({ value: w.id, label: `${w.name} (${lgaMap[w.lgaId]?.name})` }))} /></Field>
        <Field label="Property ID (optional)" hint={f.pid ? (prem ? `Found: ${prem.name}` : "No match") : undefined}><Input value={f.pid} onChange={(e) => setF({ ...f, pid: e.target.value })} placeholder="OG-ABS05-00012" /></Field>
      </div>
      <Field label="Description" className="mt-4"><Textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
      <div className="mt-3"><Checkbox label="Anonymous report (illegal dumping) — tracking reference only" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} /></div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!f.text} onClick={() => { log({ type: f.type, channel: f.channel, wardId: prem?.wardId ?? f.wardId, premisesId: prem?.id, text: f.text, anonymous: f.anonymous }); onClose(); }}>Submit & route</Button>
      </div>
    </Modal>
  );
}
