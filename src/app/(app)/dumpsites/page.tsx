"use client";

import { Ban, LogIn, Scale, Truck, Users } from "lucide-react";
import { addDays, format } from "date-fns";
import { useMemo, useState } from "react";
import { GroupedBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { WardMap } from "@/components/ward-map";
import { MiniStat } from "@/components/widgets";
import { CATEGORY_META, SERIES } from "@/lib/catalog";
import { cx, fdate, fdt, kCompact, num, pct, tonnes } from "@/lib/format";
import { useData, usePeriod, useQueryParam } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { pspStats } from "@/lib/selectors";
import { useMe, usePspMap, useStore } from "@/lib/store";
import type { Category } from "@/lib/types";

type Tab = "gate" | "recon" | "scavengers";

export default function DumpsitesPage() {
  const me = useMe()!;
  const d = useData();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "gate";
  const [site, setSite] = useState<string>("");
  const [logOpen, setLogOpen] = useState(false);
  const pspMap = usePspMap();
  const now = new Date(d.clock);
  const today = format(now, "yyyy-MM-dd");
  const todayLogs = d.gateLogs.filter((g) => g.at.slice(0, 10) === today);
  const perSite = useMemo(
    () => Object.fromEntries(d.sites.map((s) => {
      const t = todayLogs.filter((g) => g.siteId === s.id);
      return [s.id, { t: t.reduce((a, g) => a + g.weightT, 0), n: t.filter((g) => !g.refused).length, refused: t.filter((g) => g.refused).length }];
    })),
    [d.sites, todayLogs],
  );
  const daily = useMemo(() => {
    const out = [];
    for (let i = 13; i >= 0; i--) {
      const day = format(addDays(now, -i), "yyyy-MM-dd");
      const row: Record<string, string | number> = { label: format(addDays(now, -i), "d MMM") };
      d.sites.forEach((s) => (row[s.id] = Math.round(d.gateLogs.filter((g) => g.siteId === s.id && g.at.slice(0, 10) === day).reduce((a, g) => a + g.weightT, 0))));
      out.push(row);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.gateLogs, d.sites, today]);
  const logs = d.gateLogs.filter((g) => !site || g.siteId === site).slice(-60).reverse();
  if (!can(me, "dumpsites.view")) return <Forbidden what="dump sites" />;

  return (
    <div className="rise">
      <PageHeader
        eyebrow="M10 · Dump sites"
        title="Dump sites"
        sub={`Gate registry by plate, QR or RFID tag; every entry logged with weighbridge reading where available. Access fee ${d.settings.gateFee ? kCompact(d.settings.gateFee) : "₦0 at launch"} (FR-104).`}
        right={can(me, "gate.log") && <Button variant="primary" onClick={() => setLogOpen(true)}><LogIn className="size-4" /> Gate entry</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Tonnes received today" value={tonnes(todayLogs.reduce((a, g) => a + g.weightT, 0))} icon={<Scale className="size-5" />} />
        <MiniStat label="Vehicle entries today" value={todayLogs.filter((g) => !g.refused).length} icon={<Truck className="size-5" />} />
        <MiniStat label="Refused (unregistered)" value={todayLogs.filter((g) => g.refused).length} icon={<Ban className="size-5" />} hint="today" />
        <MiniStat label="Registered scavengers" value={d.scavengers?.length ?? 0} icon={<Users className="size-5" />} onClick={() => setTabQ("scavengers")} />
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-5">
          <CardHeader title="Government-designated sites" sub="Tap a pin to filter the gate log" />
          <div className="p-4 pt-3">
            <WardMap compact colors={Object.fromEntries(d.wards.map((w) => [w.id, "#f1ebe1"]))} pins={d.sites.map((s) => ({ id: s.id, xy: s.xy, label: s.name.split(",")[0] }))} onPin={(id) => setSite(id === site ? "" : id)} height={340} />
          </div>
        </Card>
        <div className="grid gap-3 sm:grid-cols-2 xl:col-span-7">
          {d.sites.map((s) => {
            const x = perSite[s.id];
            return (
              <button key={s.id} onClick={() => setSite(site === s.id ? "" : s.id)} className={cx("rounded-[var(--radius-card)] border bg-surface p-4 text-left transition-all", site === s.id ? "border-sun ring-2 ring-sun/20" : "border-line hover:border-sun/40")}>
                <div className="flex items-center justify-between"><span className="text-[14px] font-bold">{s.name}</span>{s.weighbridge ? <Badge tone="good">weighbridge</Badge> : <Badge>est. weight</Badge>}</div>
                <div className="text-[12px] text-ink-3">{s.hours} · gatekeepers {s.gatekeepers.join(", ")}</div>
                <div className="mt-3 flex items-end justify-between">
                  <div><div className="text-[24px] font-bold tnum">{tonnes(x.t)}</div><div className="text-[11.5px] text-ink-3">today · {x.n} vehicles{x.refused ? ` · ${x.refused} refused` : ""}</div></div>
                  <div className="w-28"><div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-sun" style={{ width: `${Math.min(100, (x.t / s.capacityT) * 100)}%` }} /></div><div className="mt-1 text-right text-[11px] text-ink-3">{pct(x.t / s.capacityT)} of {s.capacityT}t/day</div></div>
                </div>
              </button>
            );
          })}
        </div>
        <Card className="xl:col-span-12">
          <CardHeader title="Daily tonnage by site" sub="Last 14 days (FR-106)" />
          <div className="px-3 pb-3"><GroupedBars data={daily} x="label" keys={d.sites.map((s, i) => ({ key: s.id, name: s.name.split(",")[0], color: SERIES[i] }))} fmt={num} height={230} stacked /></div>
        </Card>
      </div>
      <Card className="mt-5">
        <div className="px-5 pt-5"><Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "gate", label: "Gate log" }, { value: "recon", label: "Tonnage reconciliation" }, { value: "scavengers", label: "Scavenger registry" }]} /></div>
        <div className="mt-4">
          {tab === "gate" && (
            <Table>
              <thead><tr><Th>Time</Th><Th>Site</Th><Th>Vehicle</Th><Th>PSP</Th><Th>Load</Th><Th className="text-right">Weight</Th><Th>Gatekeeper</Th><Th>Result</Th></tr></thead>
              <tbody>
                {logs.map((g) => (
                  <tr key={g.id} className={cx(g.refused && "bg-crit-soft/40")}>
                    <Td>{fdt(g.at)}</Td><Td>{d.sites.find((s) => s.id === g.siteId)?.name.split(",")[0]}</Td><Td className="font-semibold">{g.plate}</Td><Td>{g.pspId ? pspMap[g.pspId]?.name : "—"}</Td>
                    <Td>{g.load === "mixed" ? "Mixed" : CATEGORY_META[g.load].label}</Td><Td className="text-right tnum">{g.weightT ? `${g.weightT.toFixed(2)}t` : "—"}</Td><Td className="text-ink-2">{g.gatekeeper}</Td>
                    <Td>{g.refused ? <Badge tone="critical">Refused</Badge> : <Badge tone="good">Admitted</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "recon" && <Recon />}
          {tab === "scavengers" && (
            <Table>
              <thead><tr><Th>ID</Th><Th>Name</Th><Th>Site</Th><Th>Registered</Th><Th>Last seen</Th></tr></thead>
              <tbody>{d.scavengers.map((s) => <tr key={s.id}><Td className="font-mono text-[12px]">{s.idNo}</Td><Td>{s.name}</Td><Td>{d.sites.find((x) => x.id === s.siteId)?.name}</Td><Td>{fdate(s.registeredAt)}</Td><Td>{fdate(s.lastSeen)}</Td></tr>)}</tbody>
            </Table>
          )}
        </div>
      </Card>
      {logOpen && <GateDialog onClose={() => setLogOpen(false)} />}
    </div>
  );
}

function Recon() {
  const d = useData();
  const { period } = usePeriod("month");
  const ps = useMemo(() => pspStats(d, period), [d, period]);
  const pspMap = usePspMap();
  const rows = Object.values(ps).filter((s) => s.pickupT > 0).sort((a, b) => b.variance - a.variance);
  return (
    <>
      <p className="px-5 pb-3 text-[12.5px] text-ink-3">FR-103 · tonnage delivered at the gate per PSP this month vs confirmed pickups. Variance above {pct(d.settings.varianceThreshold)} opens a review case.</p>
      <Table>
        <thead><tr><Th>PSP</Th><Th className="text-right">Confirmed pickups</Th><Th className="text-right">Delivered at gate</Th><Th className="text-right">Variance</Th><Th>Review</Th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.pspId}>
              <Td className="font-semibold">{pspMap[s.pspId]?.name}</Td><Td className="text-right tnum">{tonnes(s.pickupT)}</Td><Td className="text-right tnum">{tonnes(s.gateT)}</Td>
              <Td className={cx("text-right font-semibold tnum", s.variance > d.settings.varianceThreshold ? "text-crit" : "text-ink")}>{pct(s.variance, 1)}</Td>
              <Td>{s.variance > d.settings.varianceThreshold ? <Badge tone="critical">Review case opened</Badge> : <Badge tone="good">Within threshold</Badge>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

function GateDialog({ onClose }: { onClose: () => void }) {
  const d = useData();
  const logGate = useStore((s) => s.logGate);
  const [f, setF] = useState({ siteId: d.sites[0].id, plate: d.vehicles[0]?.plate ?? "", weight: 6.5, load: "residential" as Category | "mixed" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const v = d.vehicles.find((x) => x.plate.toUpperCase() === f.plate.trim().toUpperCase() || x.tag === f.plate.trim().toUpperCase());
  const lastIn = v ? d.gateLogs.filter((g) => g.vehicleId === v.id).slice(-1)[0] : null;
  return (
    <Modal open onClose={onClose} title="Gate entry (gatekeeper app)">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Site"><Select value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })} options={d.sites.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label="Plate, QR or RFID tag" hint={v ? `Registered: ${d.psps.find((p) => p.id === v.pspId)?.name} · ${v.type} · inspection ${v.inspection}${lastIn ? ` · last in ${fdt(lastIn.at)}` : ""}` : f.plate ? "Not in the registry — will be refused" : undefined}><Input value={f.plate} onChange={(e) => (setF({ ...f, plate: e.target.value }), setMsg(null))} /></Field>
        <Field label="Weighbridge reading (t)"><Input type="number" step="0.1" value={f.weight} onChange={(e) => setF({ ...f, weight: Number(e.target.value) })} /></Field>
        <Field label="Load category"><Select value={f.load} onChange={(e) => setF({ ...f, load: e.target.value as Category })} options={[...["residential", "commercial", "market", "industrial"].map((c) => ({ value: c, label: CATEGORY_META[c as Category].label })), { value: "mixed", label: "Mixed" }]} /></Field>
      </div>
      {msg && <p className={cx("mt-4 rounded-xl px-3.5 py-2.5 text-[12.5px]", msg.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{msg.t}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={() => { const r = logGate(f.siteId, f.plate, f.weight, f.load); setMsg(r.ok ? { ok: true, t: "Entry logged. Gate logs cannot be deleted; corrections create a linked entry (FR-102)." } : { ok: false, t: r.error }); }}>Log entry</Button>
      </div>
    </Modal>
  );
}
