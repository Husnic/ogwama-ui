"use client";

import { BadgeCheck, ClipboardCheck, FileWarning, Search, Truck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import { MiniStat } from "@/components/widgets";
import { ReviewDialog } from "@/components/psp-review";
import { CATEGORY_META, LICENCE_META, PSP_CHECKLIST } from "@/lib/catalog";
import { cx, fdate, num, pct } from "@/lib/format";
import { useData, usePeriod, useQueryParam } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { pspStats } from "@/lib/selectors";
import { licenceState, useLgaMap, useMe, usePspMap, useStaffMap, useStore } from "@/lib/store";
import type { Psp } from "@/lib/types";

type Tab = "registry" | "applications" | "fleet";

export default function PspsPage() {
  const me = useMe()!;
  const d = useData();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "registry";
  const [q, setQ] = useState("");
  const { period } = usePeriod("quarter");
  const ps = useMemo(() => pspStats(d, period), [d, period]);
  const lgaMap = useLgaMap();
  const now = ts(d.clock);
  const [review, setReview] = useState<string | null>(null);
  if (!can(me, "psp.view")) return <Forbidden what="PSP licensing" />;

  const registered = d.psps.filter((p) => p.licence.status !== "pending" && p.licence.status !== "rejected");
  const apps = d.psps.filter((p) => p.application && !p.application.decision);
  const states = registered.map((p) => licenceState(p, now, d.settings));
  const rows = registered.filter((p) => !q || `${p.name} ${p.code}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="rise">
      <PageHeader eyebrow="M02 · PSP registration, licensing & fleet" title="PSPs & fleet" sub="Private sector participants licensed to collect waste in allocated wards. Quarter-to-date performance." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Licensed PSPs" value={states.filter((s) => s === "active" || s === "expiring").length} icon={<BadgeCheck className="size-5" />} />
        <MiniStat label="Expiring ≤ 60 days" value={states.filter((s) => s === "expiring").length} icon={<FileWarning className="size-5" />} hint="reminders 60/30/7" />
        <MiniStat label="Expired / suspended" value={states.filter((s) => s === "grace" || s === "suspended").length} icon={<FileWarning className="size-5" />} />
        <MiniStat label="Applications in review" value={apps.length} icon={<ClipboardCheck className="size-5" />} onClick={() => setTabQ("applications")} active={tab === "applications"} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "registry", label: "Registry", count: registered.length }, { value: "applications", label: "Applications", count: apps.length }, { value: "fleet", label: "Vehicle registry", count: d.vehicles.length }]} />
          {tab === "registry" && (
            <div className="relative w-64">
              <Search className="absolute top-3 left-3 size-4 text-ink-3" />
              <Input className="pl-9" placeholder="Search PSP" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
        </div>
        <div className="mt-4">
          {tab === "registry" && (
            <Table>
              <thead>
                <tr>
                  <Th>PSP</Th><Th>Base</Th><Th>Categories</Th><Th>Licence</Th><Th className="text-right">Wards</Th><Th className="text-right">Premises / capacity</Th><Th className="text-right">On-time</Th><Th className="text-right">Score</Th><Th>Flags</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const s = ps[p.id];
                  const st = licenceState(p, now, d.settings);
                  return (
                    <tr key={p.id} className="hover:bg-surface-2/60">
                      <Td><Link href={`/psps/${p.id}`} className="font-semibold text-ink hover:text-brand-ink">{p.name}</Link><div className="text-[11.5px] text-ink-3">{p.code} · {p.cac}</div></Td>
                      <Td className="text-ink-2">{lgaMap[p.lgaBase]?.name}</Td>
                      <Td><div className="flex flex-wrap gap-1">{p.categories.map((c) => <span key={c} className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: CATEGORY_META[c].color }}>{CATEGORY_META[c].short}</span>)}</div></Td>
                      <Td><StatusBadge meta={LICENCE_META} value={st} /><div className="mt-0.5 text-[11px] text-ink-3">to {fdate(p.licence.expiresAt)}</div></Td>
                      <Td className="text-right tnum">{s.wards}</Td>
                      <Td className="text-right tnum"><span className={cx(s.capacityUse > 1 && "font-bold text-crit")}>{num(s.premises)} / {num(p.capacity)}</span></Td>
                      <Td className="text-right tnum">{s.runs ? pct(s.onTimePct) : "—"}</Td>
                      <Td className="text-right"><span className={cx("inline-block min-w-10 rounded-full px-2 py-0.5 text-center text-[12px] font-bold tnum", s.score >= 85 ? "bg-good-soft text-good" : s.score >= 70 ? "bg-warn-soft text-warn" : s.runs ? "bg-crit-soft text-crit" : "bg-surface-3 text-ink-3")}>{s.runs ? s.score : "—"}</span></Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {p.remittanceBlocked && <Badge tone="critical">Field batches blocked</Badge>}
                          {s.overdueRemit > 0 && !p.remittanceBlocked && <Badge tone="warning">{s.overdueRemit} remittance overdue</Badge>}
                          {p.vendorLicence && <Badge tone="info">Also vendor</Badge>}
                          {p.application && !p.application.decision && <Badge tone="info">Renewal in review</Badge>}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {tab === "applications" && (
            <div className="grid gap-3 px-5 pb-5 md:grid-cols-2 xl:grid-cols-3">
              {apps.map((p) => (
                <AppCard key={p.id} p={p} onOpen={() => setReview(p.id)} />
              ))}
              {!apps.length && <p className="py-10 text-center text-[13px] text-ink-3 md:col-span-3">No applications waiting.</p>}
            </div>
          )}
          {tab === "fleet" && <Fleet />}
        </div>
      </Card>
      {review && <ReviewDialog pspId={review} onClose={() => setReview(null)} />}
    </div>
  );
}

function AppCard({ p, onOpen }: { p: Psp; onOpen: () => void }) {
  const a = p.application!;
  const lgaMap = useLgaMap();
  const done = Object.values(a.checklist).filter(Boolean).length;
  return (
    <button onClick={onOpen} className="rounded-2xl border border-line p-4 text-left transition-all hover:-translate-y-0.5 hover:border-brand/40">
      <div className="flex items-center justify-between">
        <Badge tone={a.kind === "renewal" ? "warning" : "info"}>{a.kind === "renewal" ? "Licence renewal" : "New registration"}</Badge>
        <span className="text-[11.5px] text-ink-3">{fdate(a.submittedAt)}</span>
      </div>
      <div className="mt-2 text-[15px] font-bold">{p.name}</div>
      <div className="text-[12px] text-ink-3">{lgaMap[p.lgaBase]?.name} · {p.cac}</div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(done / PSP_CHECKLIST.length) * 100}%` }} /></div>
      <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-3">
        <span>{done}/{PSP_CHECKLIST.length} checks</span>
        <span className="font-semibold text-ink-2">{a.verifiedBy ? "Awaiting director decision" : "Awaiting Operations verification"}</span>
      </div>
      {p.docs.some((x) => x.status === "missing") && <div className="mt-2 text-[11.5px] font-semibold text-crit">Missing mandatory document — submission blocked</div>}
    </button>
  );
}

function Fleet() {
  const me = useMe()!;
  const d = useData();
  const pspMap = usePspMap();
  const setInsp = useStore((s) => s.setVehicleInspection);
  const [f, setF] = useState("all");
  const rows = d.vehicles.filter((v) => f === "all" || v.inspection === f);
  return (
    <>
      <div className="flex items-center gap-2 px-5 pb-3">
        <Select className="h-9 w-48 rounded-full" value={f} onChange={(e) => setF(e.target.value)} options={[{ value: "all", label: "All inspections" }, { value: "passed", label: "Passed" }, { value: "due", label: "Due" }, { value: "failed", label: "Failed" }]} />
        <span className="text-[12px] text-ink-3"><Truck className="mb-0.5 inline size-3.5" /> A vehicle can belong to only one PSP (FR-011); gate tags are checked at dump sites.</span>
      </div>
      <Table>
        <thead><tr><Th>Plate</Th><Th>PSP</Th><Th>Type</Th><Th className="text-right">Capacity</Th><Th>Chassis</Th><Th>Gate tag</Th><Th>Driver</Th><Th>Inspection</Th><Th /></tr></thead>
        <tbody>
          {rows.slice(0, 200).map((v) => (
            <tr key={v.id}>
              <Td className="font-semibold">{v.plate}</Td>
              <Td><Link className="hover:text-brand-ink" href={`/psps/${v.pspId}`}>{pspMap[v.pspId]?.name}</Link></Td>
              <Td>{v.type}</Td>
              <Td className="text-right tnum">{v.capacityT}t</Td>
              <Td className="text-ink-3">{v.chassis}</Td>
              <Td className="text-ink-3">{v.tag}</Td>
              <Td>{v.driver}</Td>
              <Td><Badge tone={v.inspection === "passed" ? "good" : v.inspection === "due" ? "warning" : "critical"}>{v.inspection}</Badge><div className="text-[11px] text-ink-3">{fdate(v.inspectedAt)}</div></Td>
              <Td>{can(me, "psp.verify") && v.inspection !== "passed" && <Button size="sm" onClick={() => setInsp(v.id, "passed")}>Mark passed</Button>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
