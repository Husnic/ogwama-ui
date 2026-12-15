"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Bubbles, RankBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { PeriodPicker } from "@/components/widgets";
import { SERIES } from "@/lib/catalog";
import { downloadCsv } from "@/lib/csv";
import { cx, kCompact, pct, tonnes } from "@/lib/format";
import { useData, usePeriod } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { pspStats, type PspStat } from "@/lib/selectors";
import { useMe, usePspMap } from "@/lib/store";
import { Button } from "@/components/ui";

type Key = keyof PspStat;
const COLS: { key: Key; label: string; fmt: (s: PspStat) => string; invert?: boolean }[] = [
  { key: "score", label: "Score", fmt: (s) => String(s.score) },
  { key: "onTimePct", label: "On-time", fmt: (s) => pct(s.onTimePct) },
  { key: "confirmRate", label: "Resident confirm", fmt: (s) => pct(s.confirmRate) },
  { key: "complaintRate", label: "Complaints /100", fmt: (s) => s.complaintRate.toFixed(1), invert: true },
  { key: "disputeRate", label: "Disputes /100 runs", fmt: (s) => s.disputeRate.toFixed(1), invert: true },
  { key: "reconScore", label: "Tonnage recon.", fmt: (s) => pct(s.reconScore) },
  { key: "settlementAccuracy", label: "Settlement acc.", fmt: (s) => pct(s.settlementAccuracy) },
  { key: "collected", label: "Collected", fmt: (s) => kCompact(s.collected) },
];

export default function PerformancePage() {
  const me = useMe()!;
  const d = useData();
  const { kind, setKind, offset, setOffset, period } = usePeriod("quarter");
  const ps = useMemo(() => pspStats(d, period), [d, period]);
  const pspMap = usePspMap();
  const [sort, setSort] = useState<Key>("score");
  const [hl, setHl] = useState<string | null>(null);
  if (!can(me, "performance.view")) return <Forbidden what="PSP performance" />;
  const rows = Object.values(ps).filter((s) => s.runs > 0);
  const col = COLS.find((c) => c.key === sort)!;
  rows.sort((a, b) => (col.invert ? (a[sort] as number) - (b[sort] as number) : (b[sort] as number) - (a[sort] as number)));
  const short = (id: string) => pspMap[id]?.name.split(" ").slice(0, 2).join(" ");

  return (
    <div className="rise">
      <PageHeader
        eyebrow="M14 · PSP performance"
        title="PSP performance"
        sub="Quarterly scorecards are generated automatically and shared with each PSP; renewal decisions reference the last four (OR-10)."
        right={
          <>
            <PeriodPicker kind={kind} setKind={setKind} offset={offset} setOffset={setOffset} label={period.label} />
            <Button onClick={() => downloadCsv(`psp-scorecards-${period.key}.csv`, ["PSP", ...COLS.map((c) => c.label), "Wards", "Premises", "Pickups (t)", "Gate (t)"], rows.map((s) => [pspMap[s.pspId]?.name, ...COLS.map((c) => c.fmt(s)), s.wards, s.premises, s.pickupT.toFixed(1), s.gateT.toFixed(1)]))}>Export</Button>
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader title="Service vs complaints" sub="On-time rate (x) against complaints per 100 premises (y); bubble = premises served. Tap to highlight." />
          <div className="px-3 pb-3"><Bubbles data={rows.map((s) => ({ id: s.pspId, label: short(s.pspId), x: s.onTimePct * 100, y: s.complaintRate, z: s.premises }))} xName="On-time %" yName="Complaints / 100" fmtX={(n) => `${n.toFixed(0)}%`} fmtY={(n) => n.toFixed(1)} height={360} onClick={setHl} highlight={hl} xRef={85} /></div>
        </Card>
        <Card className="xl:col-span-5">
          <CardHeader title="Scorecard ranking" sub="Composite FR-140 score" />
          <div className="px-3 pb-3"><RankBars data={[...rows].sort((a, b) => b.score - a.score).map((s) => ({ id: s.pspId, label: short(s.pspId), value: s.score }))} fmt={(n) => String(Math.round(n))} highlight={hl} onClick={setHl} color={SERIES[0]} labelWidth={150} /></div>
        </Card>
        <Card className="xl:col-span-12">
          <CardHeader title="League table" sub={`${period.label} · tap a column to sort`} />
          <Table className="mt-3">
            <thead><tr><Th>#</Th><Th>PSP</Th><Th className="text-right">Wards</Th><Th className="text-right">Pickups</Th>{COLS.map((c) => <Th key={c.key} className="text-right" onClick={() => setSort(c.key)} active={sort === c.key} dir={c.invert ? "asc" : "desc"}>{c.label}</Th>)}<Th className="text-right">Overdue remit.</Th></tr></thead>
            <tbody>
              {rows.map((s, i) => (
                <tr key={s.pspId} className={cx("hover:bg-surface-2/60", hl === s.pspId && "bg-gold-soft")} onClick={() => setHl(s.pspId)}>
                  <Td className="text-ink-3 tnum">{i + 1}</Td>
                  <Td><Link href={`/psps/${s.pspId}`} className="font-semibold hover:text-brand-ink">{pspMap[s.pspId]?.name}</Link></Td>
                  <Td className="text-right tnum">{s.wards}</Td>
                  <Td className="text-right tnum">{tonnes(s.pickupT)}</Td>
                  {COLS.map((c) => <Td key={c.key} className={cx("text-right tnum", c.key === "score" && "font-bold", c.key === "score" && (s.score >= 85 ? "text-good" : s.score >= 70 ? "text-warn" : "text-crit"))}>{c.fmt(s)}</Td>)}
                  <Td className={cx("text-right tnum", s.overdueRemit && "font-bold text-crit")}>{s.overdueRemit}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
