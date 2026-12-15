"use client";

import { Camera, Gavel, Repeat, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { RankBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { CASE_FLOW, CASE_STATUS, OFFENCES, OUTCOME_META, SERIES } from "@/lib/catalog";
import { cx, fdate, fdt, nairaK, num } from "@/lib/format";
import { useData, useQueryParam, useScope } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { useLgaMap, useMe, useStaffMap, useStore, useWardMap } from "@/lib/store";
import type { CaseOutcome, CaseStatus } from "@/lib/types";

export default function EnforcementPage() {
  const me = useMe()!;
  const d = useData();
  const { scope, lgas } = useScope();
  const [idQ, setIdQ] = useQueryParam("id");
  const [stage, setStage] = useState<CaseStatus | "">("");
  const [capture, setCapture] = useState(false);
  const wardMap = useWardMap();
  const staffMap = useStaffMap();
  const mine = useMemo(() => d.cases.filter((c) => !scope || scope.has(c.wardId)), [d.cases, scope]);
  const repeat = useMemo(() => {
    const m = new Map<string, number>();
    mine.forEach((c) => c.offender.premisesId && m.set(c.offender.premisesId, (m.get(c.offender.premisesId) ?? 0) + 1));
    return m;
  }, [mine]);
  if (!can(me, "enforcement.view")) return <Forbidden what="enforcement" />;
  const rows = mine.filter((c) => !stage || c.status === stage).slice().reverse().slice(0, 80);
  const resolved = mine.filter((c) => c.status === "resolved");
  const outcomes = (Object.keys(OUTCOME_META) as CaseOutcome[]).map((o) => ({ id: o, label: OUTCOME_META[o], value: resolved.filter((c) => c.outcome === o).length }));
  const fines = resolved.filter((c) => c.outcome === "paid").reduce((a, c) => a + c.fine, 0);

  return (
    <div className="rise">
      <PageHeader
        eyebrow={`M11 · Enforcement${lgas ? " · ward-limited (FR-117)" : ""}`}
        title="Enforcement"
        sub="Traceable from detection to fine payment, community service or court. No case closes without a single final outcome."
        right={can(me, "case.capture") && <Button variant="primary" onClick={() => setCapture(true)}><Camera className="size-4" /> Capture incident</Button>}
      />
      <div className="mb-5 rounded-2xl border border-gold/40 bg-gold-soft px-4 py-3 text-[12.5px] text-gold-ink">
        <b>Legal review gate (FR-118):</b> this workflow records arrests and charges only as approved by the agency’s legal team before go-live. Stages and fines are configurable.
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-5">
        {CASE_FLOW.map((s) => (
          <button key={s} onClick={() => setStage(stage === s ? "" : s)} className={cx("rounded-[var(--radius-card)] border bg-surface p-4 text-left transition-all", stage === s ? "border-brand ring-2 ring-brand/15" : "border-line hover:border-brand/40")}>
            <div className="text-[24px] font-bold tnum">{mine.filter((c) => c.status === s).length}</div>
            <div className="text-[12.5px] text-ink-2">{CASE_STATUS[s].label}</div>
          </button>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader title={stage ? CASE_STATUS[stage].label : "All cases"} sub={`${num(rows.length)} shown · latest first`} />
          <Table className="mt-3">
            <thead><tr><Th>Case</Th><Th>Offence</Th><Th>Ward</Th><Th>Offender</Th><Th className="text-right">Fine</Th><Th>Officer</Th><Th>Status</Th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setIdQ(c.id)}>
                  <Td><div className="font-mono text-[12px] font-semibold">{c.no}</div><div className="text-[11px] text-ink-3">{fdate(c.at)}</div></Td>
                  <Td>{c.offence}</Td><Td>{wardMap[c.wardId]?.name}</Td>
                  <Td>{c.offender.unknown ? <span className="text-ink-3">Unknown offender</span> : c.offender.name}{c.offender.premisesId && (repeat.get(c.offender.premisesId) ?? 0) > 1 && <Badge tone="critical" className="ml-1"><Repeat className="size-3" /> repeat</Badge>}</Td>
                  <Td className="text-right tnum">{nairaK(c.fine)}</Td><Td>{staffMap[c.officerId]?.name}</Td>
                  <Td><StatusBadge meta={CASE_STATUS} value={c.status} />{c.outcome && <div className="text-[11px] text-ink-3">{OUTCOME_META[c.outcome]}</div>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <div className="flex flex-col gap-5 xl:col-span-4">
          <Card className="overflow-hidden">
            <CardHeader title="Incident map" sub="Open cases" />
            <div className="p-4 pt-3"><WardMap compact colors={Object.fromEntries(d.wards.map((w) => [w.id, "#f1ebe1"]))} focusLgas={lgas} dots={mine.filter((c) => c.status !== "resolved").map((c) => ({ id: c.id, xy: c.xy, color: "#3b6fd8", r: 3, title: `${c.no} · ${c.offence}` }))} height={280} /></div>
          </Card>
          <Card>
            <CardHeader title="Final outcomes" sub={`${num(resolved.length)} resolved · ${nairaK(fines)} fines paid online`} right={<Scale className="size-4 text-ink-3" />} />
            <div className="px-3 pb-3"><RankBars data={outcomes} fmt={num} color={SERIES[2]} labelWidth={130} /></div>
          </Card>
        </div>
      </div>
      {idQ && d.cases.find((c) => c.id === idQ) && <CaseDialog id={idQ} onClose={() => setIdQ(null)} />}
      {capture && <CaptureDialog onClose={() => setCapture(false)} />}
    </div>
  );
}

function CaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const wardMap = useWardMap();
  const step = useStore((s) => s.caseStep);
  const outcome = useStore((s) => s.caseOutcome);
  const c = d.cases.find((x) => x.id === id)!;
  const [note, setNote] = useState("");
  const [oc, setOc] = useState<CaseOutcome>("paid");
  const [msg, setMsg] = useState("");
  const idx = CASE_FLOW.indexOf(c.status);
  const nextLabel = { reported: "Verify incident", verified: "Approve & serve notice", notice_issued: "Move to review", under_review: "", resolved: "" }[c.status];
  return (
    <Modal open onClose={onClose} title={`${c.no} · ${c.offence}`} wide>
      <div className="mb-5 flex items-center gap-1">
        {CASE_FLOW.map((s, i) => (
          <div key={s} className="flex flex-1 items-center gap-1">
            <div className={cx("h-1.5 flex-1 rounded-full", i <= idx ? "bg-brand" : "bg-surface-3")} />
            <span className={cx("text-[11px] font-semibold whitespace-nowrap", i <= idx ? "text-brand-ink" : "text-ink-3")}>{CASE_STATUS[s].label}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2 text-[12.5px]">
          <div className="grid grid-cols-2 gap-2">
            <div><span className="text-ink-3">Ward</span><div className="font-semibold">{wardMap[c.wardId]?.name}</div></div>
            <div><span className="text-ink-3">Captured</span><div className="font-semibold">{fdt(c.at)}</div></div>
            <div><span className="text-ink-3">Offender</span><div className="font-semibold">{c.offender.unknown ? "Unknown offender" : c.offender.name}</div></div>
            <div><span className="text-ink-3">Evidence</span><div className="font-semibold">{c.evidence} photos · {c.witnesses} witnesses · GPS</div></div>
            <div><span className="text-ink-3">Fine</span><div className="font-semibold">{nairaK(c.fine)}</div></div>
            <div><span className="text-ink-3">Notice</span><div className="font-semibold">{c.noticeNo ?? "—"}</div></div>
            {c.court && <div className="col-span-2"><span className="text-ink-3">Court</span><div className="font-semibold">{c.court.court} · {fdate(c.court.date)} · {c.court.result}</div></div>}
            {c.communityService && <div className="col-span-2"><span className="text-ink-3">Community service</span><div className="font-semibold">{c.communityService.hours}h · signed off by {staffMap[c.communityService.signedOffBy ?? ""]?.name ?? "supervisor"}</div></div>}
          </div>
          {c.status !== "resolved" && (
            <div className="space-y-3 border-t border-line pt-3">
              <Field label="Note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                {nextLabel && <Button variant="primary" onClick={() => { const r = step(c.id, note); setMsg(r.ok ? "" : r.error); setNote(""); }}>{nextLabel}</Button>}
              </div>
              {(c.status === "notice_issued" || c.status === "under_review") && (
                <div className="flex items-end gap-2">
                  <Field label="Final outcome" className="flex-1"><Select value={oc} onChange={(e) => setOc(e.target.value as CaseOutcome)} options={Object.entries(OUTCOME_META).map(([k, v]) => ({ value: k, label: v }))} /></Field>
                  <Button onClick={() => { const r = outcome(c.id, oc, note); setMsg(r.ok ? "" : r.error); }}><Gavel className="size-4" /> Close case</Button>
                </div>
              )}
              {msg && <p className="rounded-xl bg-crit-soft px-3 py-2 text-crit">{msg}</p>}
              {!can(me, "case.approve") && <p className="text-[11.5px] text-ink-3">Verification, notices and closure need an Enforcement Supervisor (segregation of duties).</p>}
            </div>
          )}
        </div>
        <ol className="relative space-y-3 border-l border-line pl-4">
          {c.history.map((h, i) => (
            <li key={i} className="text-[12.5px]">
              <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-brand" />
              <div>{h.text}</div>
              <div className="text-[11px] text-ink-3">{fdt(h.at)} · {staffMap[h.by]?.name ?? h.by}</div>
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}

function CaptureDialog({ onClose }: { onClose: () => void }) {
  const d = useData();
  const { scope } = useScope();
  const lgaMap = useLgaMap();
  const capture = useStore((s) => s.captureCase);
  const wards = d.wards.filter((w) => !scope || scope.has(w.id));
  const [f, setF] = useState({ offenceId: OFFENCES[0].id, wardId: wards[0]?.id, offender: "", pid: "", evidence: 2, witnesses: 1 });
  const prem = d.premises.find((p) => p.pid.toLowerCase() === f.pid.trim().toLowerCase());
  return (
    <Modal open onClose={onClose} title="Capture incident (officer app · works offline)">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Offence"><Select value={f.offenceId} onChange={(e) => setF({ ...f, offenceId: e.target.value })} options={OFFENCES.map((o) => ({ value: o.id, label: `${o.label} · ${nairaK(o.fine)}` }))} /></Field>
        <Field label="Ward (your assigned wards only)"><Select value={f.wardId} onChange={(e) => setF({ ...f, wardId: e.target.value })} options={wards.map((w) => ({ value: w.id, label: `${w.name} (${lgaMap[w.lgaId]?.name})` }))} /></Field>
        <Field label="Offender name (blank = unknown)"><Input value={f.offender} onChange={(e) => setF({ ...f, offender: e.target.value })} /></Field>
        <Field label="Linked property ID (optional)" hint={f.pid ? (prem ? prem.name : "No match") : undefined}><Input value={f.pid} onChange={(e) => setF({ ...f, pid: e.target.value })} /></Field>
        <Field label="Photos"><Input type="number" min={1} value={f.evidence} onChange={(e) => setF({ ...f, evidence: Number(e.target.value) })} /></Field>
        <Field label="Witnesses"><Input type="number" min={0} value={f.witnesses} onChange={(e) => setF({ ...f, witnesses: Number(e.target.value) })} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { capture({ offenceId: f.offenceId, wardId: prem?.wardId ?? f.wardId, offender: f.offender, premisesId: prem?.id, evidence: f.evidence, witnesses: f.witnesses }); onClose(); }}>Submit for verification</Button>
      </div>
    </Modal>
  );
}
