"use client";

import { AlertTriangle, ArrowRight, CalendarClock, Check, GitCompareArrows, History, ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Forbidden } from "@/components/guard";
import { Badge, Button, Card, CardHeader, Chip, Field, Modal, PageHeader, Segmented, Select, Textarea } from "@/components/ui";
import { WardMap, type MapDot } from "@/components/ward-map";
import { CATEGORIES, CATEGORY_META, PREMISES_STATUS, PSP_PALETTE } from "@/lib/catalog";
import { cx, fdate, num, pct } from "@/lib/format";
import { useData, usePeriod, useQueryParam, useScope } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { activeAllocations, gapAlerts, pspStats, wardStats } from "@/lib/selectors";
import { licenceState, useLgaMap, useMe, usePspMap, useStaffMap, useStore, useWardMap } from "@/lib/store";
import type { Category } from "@/lib/types";

type Layer = "allocation" | "gaps" | "premises" | "complaints" | "enumeration" | "live";
const LAYERS: { value: Layer; label: string }[] = [
  { value: "allocation", label: "PSP allocation" },
  { value: "gaps", label: "Coverage gaps" },
  { value: "premises", label: "Premises" },
  { value: "complaints", label: "Open issues" },
  { value: "enumeration", label: "Enumeration" },
  { value: "live", label: "Rollout" },
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function MapPage() {
  const me = useMe()!;
  const d = useData();
  const { lgas: myLgas, scope } = useScope();
  const [wardQ, setWardQ] = useQueryParam("ward");
  const [layerQ, setLayerQ] = useQueryParam("layer");
  const layer = (layerQ as Layer) || "allocation";
  const [cat, setCat] = useState<Category>("residential");
  const [lgaFilter, setLgaFilter] = useState<string>("");
  const { period } = usePeriod("month");
  const pspMap = usePspMap();
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const act = useMemo(() => activeAllocations(d), [d]);
  const ws = useMemo(() => wardStats(d, period), [d, period]);
  const gaps = useMemo(() => gapAlerts(d, period), [d, period]);
  const ward = wardQ;
  if (!can(me, "map.view")) return <Forbidden what="the service map" />;

  const pspColor = (id: string) => PSP_PALETTE[(Number(id.replace(/\D/g, "")) - 1) % PSP_PALETTE.length];
  const now = ts(d.clock);
  const focus = myLgas ?? (lgaFilter ? [lgaFilter] : null);

  let colors: Record<string, string> | undefined;
  let values: Record<string, number> | undefined;
  let legend: { label: string; color: string }[] | undefined;
  let hatch: Set<string> | undefined;
  let hatchLabel = "";
  let dots: MapDot[] | undefined;
  if (layer === "allocation") {
    colors = {};
    const used = new Map<string, string>();
    for (const w of d.wards) {
      const a = act.get(`${w.id}|${cat}`);
      if (a) {
        colors[w.id] = pspColor(a.pspId);
        if (!focus || focus.includes(w.lgaId)) used.set(a.pspId, pspColor(a.pspId));
      }
    }
    legend = [...used.entries()].slice(0, 10).map(([id, c]) => ({ label: pspMap[id]?.name.replace(/ (Ltd|Co\.|Services|Enterprises)$/, "") ?? id, color: c }));
    hatch = new Set(d.wards.filter((w) => !act.get(`${w.id}|${cat}`) || pspMap[act.get(`${w.id}|${cat}`)!.pspId]?.licence.status === "suspended").map((w) => w.id));
    hatchLabel = "No active PSP (or suspended)";
  } else if (layer === "gaps") {
    colors = Object.fromEntries(d.wards.map((w) => [w.id, ws[w.id].gaps.length ? "#f59a48" : ws[w.id].premises ? "#b0dcba" : "#eceee6"]));
    legend = [{ label: "Gap: premises without an active PSP", color: "#f59a48" }, { label: "Fully allocated", color: "#b0dcba" }];
    gaps.over.forEach(() => void 0);
  } else if (layer === "enumeration") {
    values = Object.fromEntries(d.wards.map((w) => [w.id, ws[w.id].enumeration]));
  } else if (layer === "live") {
    colors = Object.fromEntries(d.wards.map((w) => [w.id, w.pilot ? "#159a3a" : w.liveFrom && ts(w.liveFrom) <= now ? "#f5c518" : w.liveFrom ? "#cfe8d2" : "#ebe4d8"]));
    legend = [{ label: "Pilot", color: "#159a3a" }, { label: "Live", color: "#f5c518" }, { label: "Scheduled wave", color: "#cfe8d2" }, { label: "Not scheduled", color: "#ebe4d8" }];
  } else if (layer === "premises") {
    colors = Object.fromEntries(d.wards.map((w) => [w.id, "#f1f3ec"]));
    const inFocus = (wid: string) => (ward ? wardMap[wid]?.lgaId === wardMap[ward]?.lgaId : !focus || focus.includes(wardMap[wid]?.lgaId));
    dots = d.premises.filter((p) => inFocus(p.wardId)).map((p) => ({ id: p.id, xy: p.xy, color: PREMISES_STATUS[p.status].color, r: 1.6, title: `${p.pid} · ${p.name} · ${PREMISES_STATUS[p.status].label}` }));
    legend = Object.values(PREMISES_STATUS).map((s) => ({ label: s.label, color: s.color }));
  } else if (layer === "complaints") {
    colors = Object.fromEntries(d.wards.map((w) => [w.id, "#f1f3ec"]));
    dots = [
      ...d.complaints.filter((c) => c.status !== "closed" && c.status !== "resolved").map((c) => ({ id: c.id, xy: c.xy, color: "#d0452f", r: 3, title: `${c.ref} · ${c.text}` })),
      ...d.cases.filter((c) => c.status !== "resolved").map((c) => ({ id: c.id, xy: c.xy, color: "#3b6fd8", r: 3, title: `${c.no} · ${c.offence}` })),
    ];
    legend = [{ label: "Open complaint", color: "#d0452f" }, { label: "Open enforcement case", color: "#3b6fd8" }];
  }

  const pending = d.requests.filter((r) => r.status === "pending");
  return (
    <div className="rise">
      <PageHeader
        eyebrow="M04 · Service areas & allocation"
        title="Service map"
        sub="One PSP per ward per category. The system blocks overlaps; overrides need the Operations Director and a recorded reason."
        right={
          !myLgas && (
            <Select className="w-56 rounded-full" value={lgaFilter} onChange={(e) => { setLgaFilter(e.target.value); setWardQ(null); }} options={[{ value: "", label: "All LGAs" }, ...d.lgas.map((l) => ({ value: l.id, label: l.name }))]} />
          )
        }
      />
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="self-start overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <Segmented size="sm" value={layer} onChange={(v) => setLayerQ(v)} options={LAYERS} />
            {layer === "allocation" && (
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <Chip key={c} active={cat === c} onClick={() => setCat(c)} color={CATEGORY_META[c].color}>{CATEGORY_META[c].label}</Chip>
                ))}
              </div>
            )}
          </div>
          <div className="p-4">
            <WardMap
              colors={colors}
              values={values}
              format={(n) => pct(n)}
              metricLabel="Premises enumerated vs estimate"
              legend={legend}
              hatch={hatch}
              hatchLabel={hatchLabel}
              dots={dots}
              selected={ward}
              onSelect={setWardQ}
              focusLgas={focus}
              pins={d.sites.map((s) => ({ id: s.id, xy: s.xy, label: s.name.split(",")[0] }))}
              hoverInfo={(wid) => {
                const a = act.get(`${wid}|${cat}`);
                return (
                  <div className="mt-1 space-y-0.5 text-[11.5px] text-ink-2">
                    <div>{num(ws[wid].premises)} premises · {pct(ws[wid].enumeration)} enumerated</div>
                    {layer === "allocation" && <div>{CATEGORY_META[cat].label}: <b className="text-ink">{a ? pspMap[a.pspId]?.name : "— no PSP"}</b></div>}
                    {ws[wid].gaps.length > 0 && <div className="font-semibold text-sun">Gap: {ws[wid].gaps.join(", ")}</div>}
                  </div>
                );
              }}
              height={640}
            />
          </div>
        </Card>

        <div className="flex flex-col gap-4 xl:col-span-4">
          {ward ? (
            <WardPanel wardId={ward} onClose={() => setWardQ(null)} />
          ) : (
            <>
              {pending.length > 0 && <Requests />}
              <Card>
                <CardHeader title="Gap alerts" sub="FR-033 · premises with no active PSP, and PSPs over capacity" right={<Badge tone={gaps.wards.length ? "warning" : "good"}>{gaps.wards.length} wards</Badge>} />
                <ul className="max-h-[420px] divide-y divide-line/70 overflow-y-auto px-5 pb-3">
                  {gaps.over.map((o) => (
                    <li key={o.pspId} className="flex items-center gap-3 py-2.5 text-[12.5px]">
                      <AlertTriangle className="size-4 shrink-0 text-crit" />
                      <span className="flex-1"><b>{pspMap[o.pspId]?.name}</b> is at {pct(o.use)} of its premises capacity</span>
                    </li>
                  ))}
                  {gaps.wards.filter((g) => !scope || scope.has(g.wardId)).map((g) => (
                    <li key={g.wardId}>
                      <button className="flex w-full items-center gap-3 py-2.5 text-left text-[12.5px] hover:text-ink" onClick={() => setWardQ(g.wardId)}>
                        <span className="size-2 shrink-0 rounded-full bg-sun" />
                        <span className="flex-1 text-ink-2">
                          <b className="text-ink">{wardMap[g.wardId]?.name}</b> · {lgaMap[wardMap[g.wardId]?.lgaId]?.name} — no active PSP for {g.gaps.map((c) => CATEGORY_META[c].label.toLowerCase()).join(", ")}
                        </span>
                        <span className="text-ink-3 tnum">{g.premises}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card>
                <CardHeader title="How allocation works" />
                <ul className="space-y-2 px-5 pb-5 text-[12.5px] text-ink-2">
                  <li>• Operations allocates gap wards directly to a PSP with an active licence.</li>
                  <li>• A second PSP for the same ward + category is <b className="text-ink">blocked</b> (no overlap). Raise a reassignment request instead.</li>
                  <li>• The Operations Director approves overrides; the reason and effective dates are kept in the allocation history and audit log.</li>
                  <li>• Expired PSPs cannot receive allocations; suspended PSPs’ wards are flagged for reassignment.</li>
                </ul>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Requests() {
  const me = useMe()!;
  const d = useData();
  const pspMap = usePspMap();
  const wardMap = useWardMap();
  const staffMap = useStaffMap();
  const decide = useStore((s) => s.decideRequest);
  const [msg, setMsg] = useState("");
  const pending = d.requests.filter((r) => r.status === "pending");
  return (
    <Card className="border-sun/40">
      <CardHeader title="Override requests" sub="Awaiting the Operations Director" right={<ShieldAlert className="size-5 text-sun" />} />
      <ul className="space-y-3 px-5 pb-5">
        {pending.map((r) => (
          <li key={r.id} className="rounded-2xl bg-surface-2 p-3.5 text-[12.5px]">
            <div className="font-bold text-ink">{wardMap[r.wardId]?.name} · {CATEGORY_META[r.category].label}</div>
            <div className="mt-0.5 text-ink-2">{pspMap[r.fromPspId ?? ""]?.name ?? "Unallocated"} → <b className="text-ink">{pspMap[r.toPspId]?.name}</b></div>
            <div className="mt-1 text-ink-3">“{r.reason}” — {staffMap[r.requestedBy]?.name}, {fdate(r.requestedAt)}</div>
            {can(me, "allocation.override") ? (
              <div className="mt-2.5 flex gap-2">
                <Button size="sm" variant="primary" onClick={() => { const x = decide(r.id, true); setMsg(x.ok ? "Override approved and applied." : x.error); }}><Check className="size-3.5" /> Approve override</Button>
                <Button size="sm" variant="danger" onClick={() => { const x = decide(r.id, false); setMsg(x.ok ? "Request rejected." : x.error); }}><X className="size-3.5" /> Reject</Button>
              </div>
            ) : (
              <div className="mt-2 text-[11.5px] font-semibold text-sun">Only the Operations Director can approve.</div>
            )}
          </li>
        ))}
      </ul>
      {msg && <p className="mx-5 mb-4 rounded-xl bg-surface-2 px-3 py-2 text-[12px] text-ink-2">{msg}</p>}
    </Card>
  );
}

function WardPanel({ wardId, onClose }: { wardId: string; onClose: () => void }) {
  const me = useMe()!;
  const d = useData();
  const pspMap = usePspMap();
  const staffMap = useStaffMap();
  const lgaMap = useLgaMap();
  const { period } = usePeriod("month");
  const ws = wardStats(d, period)[wardId];
  const ps = pspStats(d, period);
  const w = d.wards.find((x) => x.id === wardId)!;
  const act = activeAllocations(d);
  const now = ts(d.clock);
  const [dlg, setDlg] = useState<Category | null>(null);
  const history = d.allocations.filter((a) => a.wardId === wardId).sort((a, b) => ts(b.from) - ts(a.from));
  const premByCat = (c: Category) => d.premises.filter((p) => p.wardId === wardId && p.category === c && p.status !== "inactive" && p.status !== "duplicate_review").length;

  return (
    <>
      <Card>
        <CardHeader
          title={w.name}
          sub={`${w.code} · ${lgaMap[w.lgaId]?.name} LGA${w.pilot ? " · pilot ward" : ""}`}
          right={<button onClick={onClose} className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2" aria-label="Close"><X className="size-4" /></button>}
        />
        <div className="grid grid-cols-3 gap-2 px-5 pt-4 text-center">
          {[["Premises", num(ws.premises)], ["Enumerated", pct(ws.enumeration)], ["Bills paid", ws.live ? pct(ws.paidPct) : "—"]].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-surface-2 py-2.5">
              <div className="text-[18px] font-bold tnum">{v}</div>
              <div className="text-[11px] text-ink-3">{k}</div>
            </div>
          ))}
        </div>
        <div className="px-5 pt-3 text-[12px] text-ink-3">
          {ws.live ? <>Live on digital channel since {fdate(w.liveFrom!)}</> : w.liveFrom ? <>Scheduled to go live {fdate(w.liveFrom)}</> : "Not yet scheduled for rollout"}
        </div>
        <ul className="mt-3 divide-y divide-line/70 border-t border-line">
          {CATEGORIES.map((c) => {
            const a = act.get(`${wardId}|${c}`);
            const p = a && pspMap[a.pspId];
            const n = premByCat(c);
            const st = p ? licenceState(p, now, d.settings) : null;
            return (
              <li key={c} className="flex items-center gap-3 px-5 py-3">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_META[c].color }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold">{CATEGORY_META[c].label} <span className="font-normal text-ink-3">· {n} premises</span></div>
                  {p ? (
                    <div className="truncate text-[12px] text-ink-2">
                      <Link href={`/psps/${p.id}`} className="hover:underline">{p.name}</Link>
                      {(st === "suspended" || st === "grace") && <Badge tone="critical" className="ml-1.5">{st === "grace" ? "licence expired" : "suspended"}</Badge>}
                      <span className="ml-1 text-ink-3"><CalendarClock className="mb-0.5 inline size-3" /> {a!.days.map((x) => DAYS[x]).join("/")} {a!.window[0]}:00–{a!.window[1]}:00</span>
                    </div>
                  ) : (
                    <div className={cx("text-[12px]", n ? "font-semibold text-sun" : "text-ink-3")}>{n ? "Gap — no active PSP" : "No PSP (no premises)"}</div>
                  )}
                </div>
                {can(me, "allocation.manage") && (
                  <Button size="sm" variant={p ? "ghost" : "primary"} onClick={() => setDlg(c)}>{p ? "Reassign" : "Allocate"}</Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Allocation history" sub="FR-034 · kept with effective dates" right={<History className="size-4 text-ink-3" />} />
        <ul className="max-h-72 divide-y divide-line/70 overflow-y-auto px-5 pb-3">
          {history.map((a) => (
            <li key={a.id} className="py-2.5 text-[12.5px]">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ background: CATEGORY_META[a.category].color }} />
                <b className="text-ink">{pspMap[a.pspId]?.name}</b>
                {!a.to && <Badge tone="good">active</Badge>}
                {a.override && <Badge tone="warning">override</Badge>}
              </div>
              <div className="mt-0.5 text-ink-3">
                {CATEGORY_META[a.category].label} · {fdate(a.from)} → {a.to ? fdate(a.to) : "present"} · by {staffMap[a.by]?.name ?? "Operations"}
                {a.reason && <> · “{a.reason}”</>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {dlg && <AllocateDialog wardId={wardId} category={dlg} onClose={() => setDlg(null)} ps={ps} />}
    </>
  );
}

function AllocateDialog({ wardId, category, onClose, ps }: { wardId: string; category: Category; onClose: () => void; ps: ReturnType<typeof pspStats> }) {
  const me = useMe()!;
  const d = useData();
  const act = activeAllocations(d);
  const cur = act.get(`${wardId}|${category}`);
  const now = ts(d.clock);
  const allocate = useStore((s) => s.allocate);
  const request = useStore((s) => s.requestReassign);
  const override = useStore((s) => s.overrideAllocate);
  const candidates = d.psps.filter((p) => p.id !== cur?.pspId && p.licence.status !== "pending" && p.licence.status !== "rejected");
  const [pspId, setPspId] = useState(candidates.find((p) => p.categories.includes(category) && licenceState(p, now, d.settings) !== "suspended")?.id ?? candidates[0]?.id);
  const [reason, setReason] = useState("");
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const affected = d.premises.filter((p) => p.wardId === wardId && p.category === category && p.status !== "inactive").length;
  const target = d.psps.find((p) => p.id === pspId);
  const isDirector = can(me, "allocation.override");

  const submit = (mode: "allocate" | "request" | "override") => {
    const r = mode === "allocate" ? allocate(wardId, category, pspId, reason) : mode === "request" ? request(wardId, category, pspId, reason) : override(wardId, category, pspId, reason);
    setRes(r.ok ? { ok: true, text: mode === "request" ? "Request sent to the Operations Director." : "Allocation saved and logged." } : { ok: false, text: r.error });
  };

  return (
    <Modal open onClose={onClose} title={`${cur ? "Reassign" : "Allocate"} ${CATEGORY_META[category].label.toLowerCase()} service`}>
      <div className="space-y-4">
        <Field label="PSP">
          <Select value={pspId} onChange={(e) => (setPspId(e.target.value), setRes(null))} options={candidates.map((p) => ({ value: p.id, label: `${p.name} — ${licenceState(p, now, d.settings)}${p.categories.includes(category) ? "" : " (category not on licence)"}` }))} />
        </Field>
        {target && (
          <div className="rounded-2xl bg-surface-2 p-3.5 text-[12.5px]">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-ink"><GitCompareArrows className="size-4" /> Scenario (FR-035)</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-ink-2">
              <span>Premises affected</span><b className="text-right text-ink tnum">{affected}</b>
              <span>{target.name.split(" ").slice(0, 2).join(" ")} capacity</span>
              <b className={cx("text-right tnum", (ps[target.id].premises + affected) / target.capacity > 1 ? "text-crit" : "text-ink")}>{pct(ps[target.id].capacityUse)} → {pct((ps[target.id].premises + affected) / target.capacity)}</b>
              {cur && <><span>Current PSP capacity</span><b className="text-right text-ink tnum">{pct(ps[cur.pspId].capacityUse)} → {pct((ps[cur.pspId].premises - affected) / (d.psps.find((p) => p.id === cur.pspId)?.capacity ?? 1))}</b></>}
              <span>On-time rate (target PSP)</span><b className="text-right text-ink tnum">{ps[target.id].runs ? pct(ps[target.id].onTimePct) : "—"}</b>
            </div>
          </div>
        )}
        <Field label="Reason" hint="Recorded in the allocation history and audit log.">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Incumbent missed 4 pickups this month; fleet below capacity" />
        </Field>
        {res && <p className={cx("rounded-xl px-3.5 py-2.5 text-[12.5px]", res.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{res.text}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {!cur && <Button variant="primary" onClick={() => submit("allocate")}>Allocate</Button>}
          {cur && (
            <>
              <Button onClick={() => submit("allocate")} title="Shows the no-overlap rule in action">Try direct assign</Button>
              {isDirector ? <Button variant="primary" onClick={() => submit("override")}>Override & reassign <ArrowRight className="size-3.5" /></Button> : <Button variant="primary" onClick={() => submit("request")}>Request director override</Button>}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
