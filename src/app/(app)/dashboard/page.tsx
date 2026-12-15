"use client";

import { ArrowRight, Gavel, Home, MapPin, MessageSquareWarning, Scale, Truck, Users, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { GroupedBars, Legend, Meter, RankBars, TrendArea } from "@/components/charts";
import { AttentionList, LiveFeed, SuccessMeasures } from "@/components/panels";
import { Card, CardHeader, LinkButton, PageHeader, Segmented } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { HeroCard, PeriodPicker, Stat } from "@/components/widgets";
import { CATEGORY_META, CHANNEL_META, ROLE_META, SEPARATION, SERIES } from "@/lib/catalog";
import { kCompact, nairaCompact, num, pct, tonnes } from "@/lib/format";
import { useData, useMonths, usePeriod, useScope } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { gapAlerts, kpis, pspStats, wardStats, type WardStat } from "@/lib/selectors";
import type { Ramp } from "@/components/ward-map";
import { licenceState, useLgaMap, useMe, useWardMap } from "@/lib/store";
import type { Category } from "@/lib/types";

type Metric = "paidPct" | "collected" | "enumeration" | "onTimePct" | "openComplaints" | "arrears";
const METRICS: { value: Metric; label: string; short: string; fmt: (n: number) => string; ramp: Ramp; liveOnly?: boolean }[] = [
  { value: "paidPct", label: "Bills paid (%)", short: "Paid %", fmt: (n) => pct(n), ramp: "rag", liveOnly: true },
  { value: "collected", label: "Collections", short: "Collections", fmt: kCompact, ramp: "sun", liveOnly: true },
  { value: "enumeration", label: "Premises enumerated (%)", short: "Enumeration", fmt: (n) => pct(n), ramp: "rag" },
  { value: "onTimePct", label: "On-time pickups (%)", short: "On-time", fmt: (n) => pct(n), ramp: "rag", liveOnly: true },
  { value: "openComplaints", label: "Open complaints", short: "Complaints", fmt: num, ramp: "warm" },
  { value: "arrears", label: "Arrears (overdue bills)", short: "Arrears", fmt: kCompact, ramp: "warm", liveOnly: true },
];
const greet = (d: Date) => (d.getHours() < 12 ? "Good morning" : d.getHours() < 17 ? "Good afternoon" : "Good evening");

export default function DashboardPage() {
  const me = useMe()!;
  const d = useData();
  const { scope, lgas: myLgas } = useScope();
  const { kind, setKind, offset, setOffset, period, prev, today } = usePeriod("month");
  const [metric, setMetric] = useState<Metric>("paidPct");
  const [ward, setWard] = useState<string | null>(null);
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const months = useMonths();

  const ws = useMemo(() => wardStats(d, period), [d, period]);
  const focus = useMemo(() => (ward ? new Set([ward]) : scope), [ward, scope]);
  const k = useMemo(() => kpis(d, period, focus), [d, period, focus]);
  const pk = useMemo(() => kpis(d, prev, focus), [d, prev, focus]);
  const series = useMemo(() => months.map((m) => ({ label: m.label, ...kpis(d, m.range, focus) })), [d, months, focus]);
  const mm = METRICS.find((x) => x.value === metric)!;
  const values = useMemo(() => Object.fromEntries(Object.values(ws).filter((s) => !mm.liveOnly || s.live).map((s) => [s.wardId, s[metric] as number])), [ws, metric, mm]);
  const notLive = useMemo(() => new Set(Object.values(ws).filter((s) => !s.live).map((s) => s.wardId)), [ws]);

  const days = (period.to.getTime() - period.from.getTime()) / 86_400_000;
  const target = (d.settings.targetMonthlyCollection * days) / 30.4;
  const settleDays = useMemo(() => {
    const paid = Object.fromEntries(d.settlements.map((s) => [s.id, ts(s.paidAt ?? s.date)]));
    let n = 0, t = 0;
    for (const p of d.payments) if (p.settlementId && ts(p.at) >= period.from.getTime() && ts(p.at) <= period.to.getTime()) { n++; t += (paid[p.settlementId] - ts(p.at)) / 86_400_000; }
    return n ? t / n : 0;
  }, [d.settlements, d.payments, period]);
  const pilotEnum = useMemo(() => {
    const pw = d.wards.filter((w) => w.pilot);
    return pw.reduce((a, w) => a + ws[w.id].verified, 0) / Math.max(1, pw.reduce((a, w) => a + w.estPremises, 0));
  }, [d.wards, ws]);
  const renewals = useMemo(() => {
    const now = ts(d.clock);
    const due = d.psps.filter((p) => ["expiring", "grace", "suspended"].includes(licenceState(p, now, d.settings)) || p.application?.kind === "renewal");
    const done = due.filter((p) => p.application?.kind === "renewal" && p.application.decision === "approved").length;
    return due.length ? done / due.length : 1;
  }, [d.psps, d.clock, d.settings]);

  const attention = useMemo(() => buildAttention(d, ws, period), [d, ws, period]);
  const w = ward ? wardMap[ward] : null;
  const wsSel: WardStat | null = ward ? ws[ward] : null;
  const channels = Object.entries(k.byChannel).map(([c, v]) => ({ id: c, label: CHANNEL_META[c as keyof typeof CHANNEL_META].label, value: v / 100 })).sort((a, b) => b.value - a.value);
  const cats = (Object.keys(k.byCategory) as Category[]).map((c) => ({ id: c, label: CATEGORY_META[c].label, value: k.byCategory[c] / 100 })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const sep = useMemo(() => {
    const t = { recyclable: 0, biodegradable: 0, nonBio: 0, disposable: 0 };
    for (const r of d.runs) if (r.status !== "scheduled" && ts(r.date + "T12:00:00") >= period.from.getTime() && ts(r.date + "T12:00:00") <= period.to.getTime() && (!focus || focus.has(r.wardId))) (Object.keys(t) as (keyof typeof t)[]).forEach((x) => (t[x] += r.sep[x] / 1000));
    return t;
  }, [d.runs, period, focus]);
  const ward_psps = useMemo(() => {
    if (!ward) return [];
    const now = ts(d.clock);
    return d.allocations.filter((a) => a.wardId === ward && ts(a.from) <= now && (!a.to || ts(a.to) > now)).map((a) => ({ cat: a.category, psp: d.psps.find((p) => p.id === a.pspId)! }));
  }, [ward, d]);
  const scopeName = myLgas ? myLgas.map((l) => lgaMap[l]?.name).join(" · ") : "Ogun State";

  return (
    <div className="rise">
      <PageHeader
        eyebrow={myLgas ? `${ROLE_META[me.role].label} · ${scopeName}` : `${ROLE_META[me.role].dept} · state-wide oversight`}
        title={`${greet(today)}, ${me.name.split(" ")[0]}`}
        sub={<>{w ? `Ward drill-down: ${w.name}, ${lgaMap[w.lgaId]?.name}` : myLgas ? "Your assigned LGAs" : "All 20 LGAs · 231 wards"} · {period.label}{offset === 0 ? " to date" : ""}</>}
        right={<PeriodPicker kind={kind} setKind={setKind} offset={offset} setOffset={setOffset} label={period.label} />}
      />

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-7">
          <CardHeader
            title="Ogun State service board"
            sub="Tap a ward to drill down (FR-151). Hatched wards are not yet live on the digital channel."
            right={<Segmented size="sm" value={metric} onChange={setMetric} options={METRICS.map((x) => ({ value: x.value, label: x.short }))} />}
          />
          <div className="p-4 pt-3">
            <WardMap values={values} ramp={mm.ramp} format={mm.fmt} metricLabel={mm.label} selected={ward} onSelect={setWard} focusLgas={myLgas} hatch={mm.liveOnly ? notLive : undefined} hatchLabel="Not yet live" pins={d.sites.map((s) => ({ id: s.id, xy: s.xy, label: s.name.split(",")[0] }))} />
          </div>
        </Card>

        <div className="flex flex-col gap-4 xl:col-span-5">
          {w && wsSel ? (
            <HeroCard
              eyebrow={`${w.code} · ${lgaMap[w.lgaId]?.name} LGA${w.pilot ? " · pilot ward" : ""}`}
              title={w.name}
              sub={<span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" />{wsSel.live ? `Live since ${new Date(w.liveFrom!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "Not yet on digital channel"}</span>}
              label={`Collected · ${period.label}`}
              value={kCompact(wsSel.collected)}
              spark={series.map((s) => s.collected)}
              footer={
                <>
                  <span>{num(wsSel.premises)} premises · {pct(wsSel.enumeration)} enumerated</span>
                  {ward_psps.slice(0, 3).map((x) => <span key={x.cat}>{CATEGORY_META[x.cat].short} {x.psp?.name.split(" ").slice(0, 2).join(" ")}</span>)}
                </>
              }
              right={<LinkButton size="sm" href={`/map?ward=${w.id}`} className="bg-white/15 text-white ring-0 hover:bg-white/25">Open ward <ArrowRight className="size-3.5" /></LinkButton>}
            />
          ) : (
            <HeroCard
              eyebrow={myLgas ? scopeName : "Ogun State · all digital channels"}
              title="Collections"
              sub={`Target ${kCompact(target)} for this period · ${pct(k.collected / Math.max(1, target))} achieved`}
              label={`Collected · ${period.label}`}
              value={kCompact(k.collected)}
              change={pk.collected ? (k.collected - pk.collected) / pk.collected : null}
              spark={series.map((s) => s.collected)}
              footer={
                <>
                  <span>Agency {kCompact(k.agencyShare)}</span>
                  <span>PSPs {kCompact(k.pspShare)}</span>
                  <span>E-service {kCompact(k.eCharge)}</span>
                  <span>{pct(k.digitalShare)} digital</span>
                </>
              }
            />
          )}
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Bills paid via agency" value={pct(w && wsSel ? wsSel.paidPct : k.paidPct)} cur={k.paidPct} prev={pk.paidPct} hint={`${num(k.paidBills)} of ${num(k.bills)} bills`} icon={<Wallet className="size-4" />} />
            <Stat label="Ward coverage" value={pct(k.wards ? k.coveredWards / k.wards : 0)} hint={`${k.gapWards} wards with gaps`} icon={<Users className="size-4" />} />
            <Stat label="On-time pickups" value={pct(k.onTimePct)} cur={k.onTimePct} prev={pk.onTimePct} hint={`${num(k.missed)} missed of ${num(k.runs)}`} icon={<Truck className="size-4" />} />
            <Stat label="Open complaints" value={num(k.openComplaints)} hint={`${pct(k.slaRate)} closed in SLA`} invert cur={k.complaints} prev={pk.complaints} icon={<MessageSquareWarning className="size-4" />} />
            <Stat label="Tonnage at dump sites" value={tonnes(k.gateT)} hint={`variance ${pct(k.variance, 1)} vs pickups`} cur={k.gateT} prev={pk.gateT} icon={<Scale className="size-4" />} />
            <Stat label="Enforcement cases" value={num(k.cases)} hint={`${num(k.openCases)} open · ${num(k.casesWithOutcome)} with outcome`} icon={<Gavel className="size-4" />} />
          </div>
        </div>

        <Card className="xl:col-span-8">
          <CardHeader title="Collections against target" sub={`Monthly, since pilot go-live · ${w ? w.name : scopeName}`} right={<Legend items={[{ label: "Collected", color: SERIES[0] }, { label: "Billed", color: "var(--ink-3)", dashed: true }]} />} />
          <div className="px-3 pt-2 pb-3">
            <TrendArea data={series.map((s) => ({ label: s.label, collected: s.collected / 100, billed: s.billed / 100 }))} x="label" y="collected" name="Collected" fmt={nairaCompact} compare="billed" compareName="Billed" height={392} />
          </div>
        </Card>
        <Card className="xl:col-span-4">
          <CardHeader title="Success measures" sub="§1.5 targets · this period" />
          <SuccessMeasures k={k} pilotEnumeration={pilotEnum} settleDays={settleDays} renewalsOnline={renewals} />
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader title="By payment channel" sub={period.label} />
          <div className="px-3 pt-1 pb-3">{channels.length ? <RankBars data={channels} fmt={nairaCompact} labelWidth={120} /> : <p className="p-6 text-center text-xs text-ink-3">No payments this period.</p>}</div>
        </Card>
        <Card className="xl:col-span-4">
          <CardHeader title="By service category" sub="Split settlement applies per category rule" />
          <div className="px-3 pt-1 pb-3">{cats.length ? <RankBars data={cats} fmt={nairaCompact} color={SERIES[1]} labelWidth={110} /> : <p className="p-6 text-center text-xs text-ink-3">No payments this period.</p>}</div>
        </Card>
        <Card className="xl:col-span-4">
          <CardHeader title="Waste separation at pickup" sub="Recorded by drivers (FR-130)" />
          <div className="px-5 pt-4 pb-5">
            <Meter fmt={(n) => tonnes(n)} rows={SEPARATION.map((s) => ({ label: s.label, value: sep[s.key], color: s.color }))} />
          </div>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader title="Tonnage: confirmed pickups vs dump-site gate" sub="Weekly reconciliation (FR-103); gate logging began 1 Sep" right={<Legend items={[{ label: "Pickups", color: SERIES[2] }, { label: "Gate", color: SERIES[1] }]} />} />
          <div className="px-3 pt-2 pb-3">
            <GroupedBars data={series.map((s) => ({ label: s.label, pickups: Math.round(s.pickupT), gate: Math.round(s.gateT) }))} x="label" keys={[{ key: "pickups", name: "Pickups (t)", color: SERIES[2] }, { key: "gate", name: "Gate (t)", color: SERIES[1] }]} fmt={num} height={360} />
          </div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHeader title="Needs attention" sub="Across your scope, right now" />
          <AttentionList items={attention} />
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader title="Top wards by collections" sub={`${period.label} · tap to focus the map`} right={<LinkButton href="/map" variant="ghost" size="sm">Service map <ArrowRight className="size-3.5" /></LinkButton>} />
          <div className="px-3 pb-3">
            <RankBars
              data={Object.values(ws).filter((s) => !scope || scope.has(s.wardId)).sort((a, b) => b.collected - a.collected).slice(0, 10).map((s) => ({ id: s.wardId, label: `${wardMap[s.wardId]?.name} (${lgaMap[wardMap[s.wardId]?.lgaId]?.name.split(/[ -/]/)[0]})`, value: s.collected / 100 }))}
              fmt={nairaCompact}
              highlight={ward}
              onClick={(id) => setWard(id)}
              labelWidth={170}
            />
          </div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHeader title="Live activity" sub="Webhooks, pickups, gate entries and complaints as they land" right={<Home className="size-4 text-ink-3" />} />
          <LiveFeed wardScope={scope} />
        </Card>
      </div>
      <p className="mt-6 text-[11px] text-ink-3">All figures assemble from logged records: bills by issue date, payments by verified-webhook date, pickups by run date, tonnage from gate logs. Amounts in naira; stored in kobo.</p>
    </div>
  );
}

function buildAttention(d: ReturnType<typeof useData>, ws: ReturnType<typeof wardStats>, period: { from: Date; to: Date }) {
  const items: { tone: "critical" | "warning" | "info"; text: string; href: string }[] = [];
  const now = ts(d.clock);
  const gaps = gapAlerts(d, period);
  const ps = pspStats(d, period);
  const blocked = d.psps.filter((p) => p.remittanceBlocked);
  blocked.forEach((p) => items.push({ tone: "critical", text: `${p.name}: field batches blocked — overdue remittances`, href: "/finance?tab=field" }));
  const susp = d.psps.filter((p) => licenceState(p, now, d.settings) === "suspended");
  susp.forEach((p) => items.push({ tone: "critical", text: `${p.name} suspended — ${ps[p.id].wards} wards flagged for reassignment`, href: `/psps/${p.id}` }));
  if (gaps.wards.length) items.push({ tone: "warning", text: `${gaps.wards.length} wards have premises but no active PSP for a category`, href: "/map?layer=gaps" });
  gaps.over.forEach((o) => items.push({ tone: "warning", text: `${d.psps.find((p) => p.id === o.pspId)?.name} at ${pct(o.use)} of premises capacity`, href: `/psps/${o.pspId}` }));
  const pendReq = d.requests.filter((r) => r.status === "pending").length;
  if (pendReq) items.push({ tone: "info", text: `${pendReq} ward reassignment request(s) awaiting director override`, href: "/map" });
  const pendLic = d.psps.filter((p) => p.application && !p.application.decision).length;
  if (pendLic) items.push({ tone: "info", text: `${pendLic} PSP registration / renewal applications in review`, href: "/psps?tab=applications" });
  const pendTariff = d.tariffs.filter((t) => t.status === "pending").length + d.splits.filter((t) => t.status === "pending").length;
  if (pendTariff) items.push({ tone: "info", text: `${pendTariff} tariff / split changes awaiting dual approval`, href: "/settings?tab=tariffs" });
  const breached = d.complaints.filter((c) => c.escalated && c.status !== "closed" && c.status !== "resolved").length;
  if (breached) items.push({ tone: "warning", text: `${breached} open complaints past SLA (escalated)`, href: "/complaints?view=breached" });
  const highVar = Object.values(ps).filter((s) => s.variance > d.settings.varianceThreshold && s.runs > 10).sort((a, b) => b.variance - a.variance).slice(0, 2);
  highVar.forEach((s) => items.push({ tone: "warning", text: `${d.psps.find((p) => p.id === s.pspId)?.name}: ${pct(s.variance)} less tonnage at gate than confirmed pickups`, href: "/dumpsites?tab=recon" }));
  const recon = d.recon.filter((r) => r.status === "open").length;
  if (recon) items.push({ tone: "info", text: `${recon} reconciliation exceptions open`, href: "/finance?tab=recon" });
  const arrears = Object.values(ws).reduce((a, s) => a + s.arrearsCount, 0);
  if (arrears) items.push({ tone: "info", text: `${num(arrears)} overdue bills — reminders can be sent by SMS / WhatsApp`, href: "/finance?tab=arrears" });
  return items.slice(0, 9);
}
