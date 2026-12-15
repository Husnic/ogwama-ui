"use client";

import { AlertOctagon, CalendarDays, CheckCircle2, Clock, Scale } from "lucide-react";
import { addDays, format } from "date-fns";
import { useMemo, useState } from "react";
import { Lines } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, CardHeader, Field, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import { MiniStat } from "@/components/widgets";
import { CATEGORY_META, RUN_STATUS, SERIES } from "@/lib/catalog";
import { cx, fdate, fdt, ftime, num, pct } from "@/lib/format";
import { useData, useQueryParam, useScope } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { activeAllocations } from "@/lib/selectors";
import { useLgaMap, useMe, usePspMap, useStaffMap, useStore, useWardMap } from "@/lib/store";

type Tab = "today" | "breaches" | "disputes" | "schedules";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function PickupsPage() {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const [wardQ] = useQueryParam("ward");
  const tab = (tabQ as Tab) || "today";
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const pspMap = usePspMap();
  const [dispute, setDispute] = useState<string | null>(null);
  const now = new Date(d.clock);
  const today = format(now, "yyyy-MM-dd");
  const runs = useMemo(() => d.runs.filter((r) => (!scope || scope.has(r.wardId)) && (!wardQ || r.wardId === wardQ)), [d.runs, scope, wardQ]);
  const todays = runs.filter((r) => r.date === today).sort((a, b) => a.window[0] - b.window[0]);
  const trend = useMemo(() => {
    const out: { label: string; onTime: number; confirm: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const day = format(addDays(now, -i), "yyyy-MM-dd");
      const rs = runs.filter((r) => r.date === day && r.status !== "scheduled");
      const served = rs.reduce((a, r) => a + r.served, 0);
      out.push({ label: format(addDays(now, -i), "d MMM"), onTime: rs.length ? Math.round((rs.filter((r) => r.status === "on_time").length / rs.length) * 100) : 0, confirm: served ? Math.round((rs.reduce((a, r) => a + r.residentConfirmed, 0) / served) * 100) : 0 });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, today]);
  if (!can(me, "pickups.view")) return <Forbidden what="pickups" />;

  const breaches = runs.filter((r) => r.status === "missed").slice(-60).reverse();
  const disputes = d.disputes.filter((x) => !scope || scope.has(x.wardId)).sort((a, b) => b.raisedAt.localeCompare(a.raisedAt));
  const openDisputes = disputes.filter((x) => x.status === "open");
  const done = todays.filter((r) => r.status !== "scheduled");

  return (
    <div className="rise">
      <PageHeader eyebrow="M07 · Scheduling & pickup verification" title="Pickups" sub={`Drivers confirm with timestamp, GPS, category, weight and photo; residents confirm or dispute within ${d.settings.disputeWindowH}h by scanning the QR sticker.${wardQ ? ` Filtered to ${wardMap[wardQ]?.name}.` : ""}`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Rounds scheduled today" value={todays.length} hint={`${done.length} closed`} icon={<CalendarDays className="size-5" />} />
        <MiniStat label="On time today" value={done.length ? pct(done.filter((r) => r.status === "on_time").length / done.length) : "—"} icon={<CheckCircle2 className="size-5" />} />
        <MiniStat label="Missed (30 days)" value={runs.filter((r) => r.status === "missed" && ts(r.date) > now.getTime() - 30 * 864e5).length} icon={<AlertOctagon className="size-5" />} onClick={() => setTabQ("breaches")} active={tab === "breaches"} />
        <MiniStat label="Open disputes" value={openDisputes.length} icon={<Scale className="size-5" />} onClick={() => setTabQ("disputes")} active={tab === "disputes"} />
      </div>
      <Card className="mb-5">
        <CardHeader title="Service level, last 30 days" sub="On-time rounds and resident confirmation rate (%)" />
        <div className="px-3 pb-3"><Lines data={trend} x="label" keys={[{ key: "onTime", name: "On-time %", color: SERIES[0] }, { key: "confirm", name: "Resident confirmed %", color: SERIES[2] }]} fmt={(n) => `${n}%`} height={220} /></div>
      </Card>
      <Card>
        <div className="px-5 pt-5">
          <Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "today", label: "Today’s rounds", count: todays.length }, { value: "breaches", label: "SLA breaches" }, { value: "disputes", label: "Disputes", count: openDisputes.length }, { value: "schedules", label: "Published schedules" }]} />
        </div>
        <div className="mt-4">
          {tab === "today" && (
            <Table>
              <thead><tr><Th>Window</Th><Th>Ward</Th><Th>Category</Th><Th>PSP</Th><Th>Vehicle</Th><Th className="text-right">Served / scheduled</Th><Th className="text-right">Weight</Th><Th className="text-right">Confirmed</Th><Th>Status</Th></tr></thead>
              <tbody>
                {todays.map((r) => (
                  <tr key={r.id} className={cx(r.status === "missed" && "bg-crit-soft/40")}>
                    <Td className="font-semibold tnum">{String(r.window[0]).padStart(2, "0")}:00–{r.window[1]}:00</Td>
                    <Td>{wardMap[r.wardId]?.name}<div className="text-[11.5px] text-ink-3">{lgaMap[wardMap[r.wardId]?.lgaId]?.name}</div></Td>
                    <Td><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: CATEGORY_META[r.category].color }} />{CATEGORY_META[r.category].label}</span></Td>
                    <Td>{pspMap[r.pspId]?.name}</Td>
                    <Td className="text-ink-3">{d.vehicles.find((v) => v.id === r.vehicleId)?.plate ?? "—"}</Td>
                    <Td className="text-right tnum">{r.status === "scheduled" ? "—" : `${r.served} / ${r.scheduled}`}</Td>
                    <Td className="text-right tnum">{r.weightKg ? `${(r.weightKg / 1000).toFixed(1)}t` : "—"}</Td>
                    <Td className="text-right tnum">{r.status === "scheduled" ? "—" : r.residentConfirmed}{r.disputed > 0 && <span className="text-crit"> · {r.disputed} disp.</span>}</Td>
                    <Td><StatusBadge meta={RUN_STATUS} value={r.status} />{r.confirmedAt && <div className="text-[11px] text-ink-3">{ftime(r.confirmedAt)}{r.reasonCode && ` · ${r.reasonCode}`}</div>}</Td>
                  </tr>
                ))}
                {!todays.length && <tr><Td colSpan={9} className="py-10 text-center text-ink-3">No rounds scheduled today in your scope.</Td></tr>}
              </tbody>
            </Table>
          )}
          {tab === "breaches" && (
            <Table>
              <thead><tr><Th>Date</Th><Th>Window</Th><Th>Ward</Th><Th>Category</Th><Th>PSP</Th><Th className="text-right">Premises affected</Th><Th>Record</Th></tr></thead>
              <tbody>
                {breaches.map((r) => (
                  <tr key={r.id}><Td className="font-semibold">{fdate(r.date, "EEE d MMM")}</Td><Td className="tnum">{r.window[0]}:00–{r.window[1]}:00</Td><Td>{wardMap[r.wardId]?.name}</Td><Td>{CATEGORY_META[r.category].label}</Td><Td>{pspMap[r.pspId]?.name}</Td><Td className="text-right tnum">{r.scheduled}</Td><Td><Badge tone="critical">SLA breach · FR-075</Badge></Td></tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "disputes" && (
            <Table>
              <thead><tr><Th>Raised</Th><Th>Premises</Th><Th>Ward</Th><Th>PSP</Th><Th>Resident says</Th><Th>Status</Th><Th /></tr></thead>
              <tbody>
                {disputes.slice(0, 60).map((x) => (
                  <tr key={x.id}>
                    <Td>{fdt(x.raisedAt)}</Td>
                    <Td className="font-mono text-[12px]">{d.premises.find((p) => p.id === x.premisesId)?.pid}</Td>
                    <Td>{wardMap[x.wardId]?.name}</Td><Td>{pspMap[x.pspId]?.name}</Td>
                    <Td className="max-w-xs text-ink-2">{x.reason}{x.pspEvidence && <div className="text-[11.5px] text-info">PSP evidence: {x.pspEvidence.text}</div>}{x.decision && <div className="text-[11.5px] text-ink-3">Decision: {x.decision}</div>}</Td>
                    <Td><Badge tone={x.status === "open" ? "warning" : x.status === "upheld" ? "critical" : "neutral"}>{x.status === "upheld" ? "upheld (PSP at fault)" : x.status}</Badge></Td>
                    <Td>{x.status === "open" && can(me, "dispute.decide") && <Button size="sm" onClick={() => setDispute(x.id)}>Decide</Button>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "schedules" && <Schedules />}
        </div>
      </Card>
      {dispute && <DisputeDialog id={dispute} onClose={() => setDispute(null)} />}
    </div>
  );
}

function Schedules() {
  const d = useData();
  const { scope } = useScope();
  const wardMap = useWardMap();
  const pspMap = usePspMap();
  const [cat, setCat] = useState("residential");
  const rows = [...activeAllocations(d).values()].filter((a) => a.category === cat && (!scope || scope.has(a.wardId)) && wardMap[a.wardId]?.liveFrom).sort((a, b) => wardMap[a.wardId].code.localeCompare(wardMap[b.wardId].code));
  return (
    <>
      <div className="flex items-center gap-3 px-5 pb-3">
        <Select className="h-9 w-48 rounded-full" value={cat} onChange={(e) => setCat(e.target.value)} options={["residential", "commercial", "market", "industrial"].map((c) => ({ value: c, label: CATEGORY_META[c as "residential"].label }))} />
        <span className="text-[12px] text-ink-3"><Clock className="mb-0.5 inline size-3.5" /> Published per ward (FR-070); drivers see the day’s premises in route order offline (FR-071).</span>
      </div>
      <Table>
        <thead><tr><Th>Ward</Th><Th>PSP</Th>{DAYS.map((x) => <Th key={x} className="text-center">{x}</Th>)}<Th>Window</Th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <Td className="font-medium">{wardMap[a.wardId]?.name} <span className="text-ink-3">{wardMap[a.wardId]?.code}</span></Td>
              <Td>{pspMap[a.pspId]?.name}</Td>
              {DAYS.map((_, i) => <Td key={i} className="text-center">{a.days.includes(i) ? <span className="inline-block size-2.5 rounded-full bg-brand" /> : <span className="inline-block size-1.5 rounded-full bg-line-strong" />}</Td>)}
              <Td className="tnum">{a.window[0]}:00–{a.window[1]}:00</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

function DisputeDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useData();
  const decide = useStore((s) => s.decideDispute);
  const staffMap = useStaffMap();
  const x = d.disputes.find((y) => y.id === id)!;
  const run = d.runs.find((r) => r.id === x.runId);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  void staffMap;
  return (
    <Modal open onClose={onClose} title="Pickup dispute (FR-074)">
      <div className="space-y-2 rounded-2xl bg-surface-2 p-3.5 text-[12.5px]">
        <div><span className="text-ink-3">Resident:</span> “{x.reason}” — {fdt(x.raisedAt)}</div>
        {run && <div><span className="text-ink-3">Driver record:</span> {run.status.replace("_", " ")} at {ftime(run.confirmedAt)}, {run.served}/{run.scheduled} premises, {(run.weightKg / 1000).toFixed(1)}t, GPS trace + photo attached</div>}
        <div><span className="text-ink-3">PSP evidence (portal):</span> {x.pspEvidence ? `${x.pspEvidence.text} — ${fdt(x.pspEvidence.at)}` : "none submitted yet"}</div>
      </div>
      <Field label="Decision" className="mt-4"><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. GPS shows truck did not enter the street; credit resident, PSP penalty applied" /></Field>
      {err && <p className="mt-3 rounded-xl bg-crit-soft px-3 py-2 text-[12.5px] text-crit">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="danger" onClick={() => { const r = decide(id, true, text); if (!r.ok) setErr(r.error); else onClose(); }}>Uphold (PSP at fault)</Button>
        <Button variant="primary" onClick={() => { const r = decide(id, false, text); if (!r.ok) setErr(r.error); else onClose(); }}>Reject dispute</Button>
      </div>
    </Modal>
  );
}
