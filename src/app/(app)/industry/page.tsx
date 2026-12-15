"use client";

import { ClipboardCheck, Factory, FileWarning, Plus, Recycle, Store } from "lucide-react";
import { useMemo, useState } from "react";
import { GroupedBars } from "@/components/charts";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { MiniStat } from "@/components/widgets";
import { LICENCE_META, SERIES } from "@/lib/catalog";
import { cx, fdate, fdt, num } from "@/lib/format";
import { useData, useQueryParam } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { can } from "@/lib/rbac";
import { licenceState, useMe, usePspMap, useStore, useWardMap } from "@/lib/store";

type Tab = "industries" | "requests" | "manifests" | "vendors" | "centres";

export default function IndustryPage() {
  const me = useMe()!;
  const d = useData();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "industries";
  const wardMap = useWardMap();
  const pspMap = usePspMap();
  const confirm = useStore((s) => s.confirmManifest);
  const [edit, setEdit] = useState<string | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [enlist, setEnlist] = useState(false);
  const decideVendor = useStore((s) => s.decideVendor);
  const [vmsg, setVmsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [rej, setRej] = useState<Record<string, string>>({});
  const now = ts(d.clock);
  const last = useMemo(() => {
    const m: Record<string, string> = {};
    d.manifests.forEach((x) => (!m[x.industryId] || x.date > m[x.industryId]) && (m[x.industryId] = x.date));
    return m;
  }, [d.manifests]);
  if (!can(me, "industry.view")) return <Forbidden what="industry compliance" />;
  const flagged = d.manifests.filter((m) => m.flag);
  const active = d.industries.filter((i) => !i.status || i.status === "active");
  const requests = d.industries.filter((i) => i.status === "pending");
  const pendingVendors = d.vendors.filter((v) => v.licence.status === "pending");
  const silent = active.filter((i) => !last[i.id] || now - ts(last[i.id]) > 30 * 864e5);
  const vendorById = Object.fromEntries(d.vendors.map((v) => [v.id, v]));
  const vendorFlags = (vid: string) => d.manifests.filter((m) => m.vendorId === vid && m.flag).length;

  return (
    <div className="rise">
      <PageHeader eyebrow="M03 · Vendor & industry compliance · M13 Recycling" title="Industry & recycling" sub="Industries hand recyclables only to designated, licensed vendors. Every handover is a two-party manifest that locks once both sides confirm." right={can(me, "industry.manage") && <Button variant="primary" onClick={() => setEnlist(true)}><Plus className="size-4" /> Enlist industry</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Industries monitored" value={active.length} hint={requests.length ? `${requests.length} requests` : undefined} icon={<Factory className="size-5" />} onClick={requests.length ? () => setTabQ("requests") : undefined} />
        <MiniStat label="Licensed vendors" value={d.vendors.filter((v) => licenceState(v, now, d.settings) !== "suspended").length} icon={<Store className="size-5" />} onClick={() => setTabQ("vendors")} />
        <MiniStat label="Compliance flags" value={flagged.length} hint="non-designated / mismatch" icon={<FileWarning className="size-5" />} onClick={() => setTabQ("manifests")} />
        <MiniStat label="No manifest in 30 days" value={silent.length} icon={<FileWarning className="size-5" />} hint="FR-023" />
      </div>
      <Card>
        <div className="px-5 pt-5"><Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "industries", label: "Industries", count: active.length }, { value: "requests", label: "Enlistment requests", count: requests.length }, { value: "manifests", label: "Manifests", count: d.manifests.length }, { value: "vendors", label: "Vendors", count: d.vendors.length + (pendingVendors.length ? 0 : 0) }, { value: "centres", label: "Recycling centres", count: d.centres.length }]} /></div>
        <div className="mt-4">
          {tab === "industries" && (
            <Table>
              <thead><tr><Th>Industry</Th><Th>Sector</Th><Th>Ward</Th><Th>Disposal PSP</Th><Th>Designated vendors</Th><Th className="text-right">Recyclables / mo</Th><Th>Last manifest</Th><Th /></tr></thead>
              <tbody>
                {active.map((i) => {
                  const stale = !last[i.id] || now - ts(last[i.id]) > 30 * 864e5;
                  return (
                    <tr key={i.id}>
                      <Td className="font-semibold">{i.name}<div className="text-[11px] font-normal text-ink-3">{i.contact}</div></Td><Td>{i.sector}</Td><Td>{wardMap[i.wardId]?.name}</Td><Td>{pspMap[i.pspId]?.name}</Td>
                      <Td><div className="flex flex-wrap gap-1">{i.vendorIds.map((v) => <Badge key={v} tone="info">{vendorById[v]?.name.split(" ").slice(0, 2).join(" ")}</Badge>)}</div></Td>
                      <Td className="text-right tnum">{num(i.monthlyRecyclableKg)} kg</Td>
                      <Td className={cx(stale && "font-semibold text-crit")}>{last[i.id] ? fdate(last[i.id]) : "never"}</Td>
                      <Td>{can(me, "industry.manage") && <Button size="sm" onClick={() => setEdit(i.id)}>Vendors</Button>}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {tab === "requests" && (
            <Table>
              <thead><tr><Th>Company</Th><Th>Sector</Th><Th>Ward</Th><Th>Contact</Th><Th className="text-right">Recyclables / mo</Th><Th>Requested</Th><Th /></tr></thead>
              <tbody>
                {requests.length === 0 && <tr><Td colSpan={7} className="py-10 text-center text-ink-3">No enlistment requests. Companies self-register at /register, or use “Enlist industry”.</Td></tr>}
                {requests.map((i) => (
                  <tr key={i.id}>
                    <Td className="font-semibold">{i.name}<div className="text-[11px] font-normal text-ink-3">{i.address}</div></Td><Td>{i.sector}</Td><Td>{wardMap[i.wardId]?.name}</Td>
                    <Td>{i.contact}<div className="text-[11px] text-ink-3">{i.email} · {i.phone}</div></Td><Td className="text-right tnum">{num(i.monthlyRecyclableKg)} kg</Td><Td>{fdt(i.appliedAt)}</Td>
                    <Td>{can(me, "industry.manage") && <Button size="sm" variant="primary" onClick={() => setReview(i.id)}><ClipboardCheck className="size-3.5" /> Review</Button>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "manifests" && (
            <Table>
              <thead><tr><Th>Manifest</Th><Th>Industry</Th><Th>Vendor</Th><Th>Material</Th><Th className="text-right">Weight</Th><Th>Confirmations</Th><Th>Compliance</Th><Th /></tr></thead>
              <tbody>
                {d.manifests.slice().reverse().slice(0, 80).map((m) => (
                  <tr key={m.id} className={cx(m.flag && "bg-crit-soft/30")}>
                    <Td><div className="font-mono text-[12px] font-semibold">{m.no}</div><div className="text-[11px] text-ink-3">{fdate(m.date)} · v{m.version}</div></Td>
                    <Td>{d.industries.find((i) => i.id === m.industryId)?.name}</Td><Td>{vendorById[m.vendorId]?.name}</Td><Td>{m.material}</Td><Td className="text-right tnum">{num(m.weightKg)} kg</Td>
                    <Td><Badge tone="good">Industry ✓</Badge> <Badge tone={m.vendorConfirmed ? "good" : "warning"}>Vendor {m.vendorConfirmed ? "✓" : "pending"}</Badge>{m.industryConfirmed && m.vendorConfirmed && <div className="text-[11px] text-ink-3">locked — corrections create v{m.version + 1}</div>}</Td>
                    <Td>{m.flag === "non_designated" ? <Badge tone="critical">Non-designated vendor</Badge> : m.flag === "weight_mismatch" ? <Badge tone="warning">Weight mismatch</Badge> : <Badge tone="good">OK</Badge>}</Td>
                    <Td>{!m.vendorConfirmed && can(me, "industry.manage") && <Button size="sm" onClick={() => confirm(m.id)}>Record vendor confirm</Button>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "vendors" && pendingVendors.length > 0 && (
            <div className="mx-5 mb-4 rounded-2xl border border-brand/40 bg-brand-tint p-4">
              <div className="mb-2 text-[13px] font-bold">Vendor applications ({pendingVendors.length})</div>
              {vmsg && <p className={cx("mb-2 text-[12.5px]", vmsg.ok ? "text-good" : "text-crit")}>{vmsg.t}</p>}
              {pendingVendors.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center gap-3 border-t border-brand/20 py-2.5 text-[13px]">
                  <span className="flex-1"><b>{v.name}</b> · {v.materials.join(", ")}<span className="block text-[11.5px] text-ink-3">{v.address} · {v.email} · submitted {fdate(v.application?.submittedAt)} · {v.docs?.length ?? 0} documents ({v.docs?.map((x) => x.label).join(", ")})</span></span>
                  {can(me, "industry.manage") && <>
                    <Button size="sm" variant="primary" onClick={() => { const r = decideVendor(v.id, true, ""); setVmsg(r.ok ? { ok: true, t: `${v.name} licensed.` } : { ok: false, t: r.error }); }}>Approve & license</Button>
                    <Input className="h-8 w-48 text-[12.5px]" placeholder="Reason if rejecting" value={rej[v.id] ?? ""} onChange={(e) => setRej({ ...rej, [v.id]: e.target.value })} />
                    <Button size="sm" variant="danger" onClick={() => { const r = decideVendor(v.id, false, rej[v.id] ?? ""); setVmsg(r.ok ? { ok: true, t: `${v.name} rejected.` } : { ok: false, t: r.error }); }}>Reject</Button>
                  </>}
                </div>
              ))}
            </div>
          )}
          {tab === "vendors" && (
            <Table>
              <thead><tr><Th>Vendor</Th><Th>Materials</Th><Th>Licence</Th><Th className="text-right">Designated by</Th><Th className="text-right">Manifests</Th><Th>Flags</Th></tr></thead>
              <tbody>
                {d.vendors.filter((v) => v.licence.status !== "pending").map((v) => (
                  <tr key={v.id}>
                    <Td className="font-semibold">{v.name}<div className="text-[11px] font-normal text-ink-3">{v.code}{v.pspId && " · also a licensed PSP (dual licence)"}</div></Td>
                    <Td>{v.materials.join(", ")}</Td>
                    <Td><StatusBadge meta={LICENCE_META} value={licenceState(v, now, d.settings)} /><div className="text-[11px] text-ink-3">{v.licence.no} · to {fdate(v.licence.expiresAt)}</div></Td>
                    <Td className="text-right tnum">{d.industries.filter((i) => i.vendorIds.includes(v.id)).length}</Td>
                    <Td className="text-right tnum">{d.manifests.filter((m) => m.vendorId === v.id).length}</Td>
                    <Td>{vendorFlags(v.id) > 1 ? <Badge tone="critical">{vendorFlags(v.id)} repeated flags</Badge> : vendorFlags(v.id) ? <Badge tone="warning">1 flag</Badge> : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {tab === "centres" && (
            <div className="grid gap-5 px-5 pb-5 xl:grid-cols-2">
              <div>
                <Table>
                  <thead><tr><Th>Centre</Th><Th>Ward</Th><Th className="text-right">Capacity</Th><Th className="text-right">This month</Th><Th className="text-right">Aggregators</Th></tr></thead>
                  <tbody>{d.centres.map((c) => <tr key={c.id}><Td className="font-semibold"><Recycle className="mr-1.5 mb-0.5 inline size-3.5 text-brand-ink" />{c.name}</Td><Td>{wardMap[c.wardId]?.name}</Td><Td className="text-right tnum">{c.capacityT}t</Td><Td className="text-right tnum">{c.throughput.at(-1)}t</Td><Td className="text-right tnum">{c.aggregators}</Td></tr>)}</tbody>
                </Table>
              </div>
              <div>
                <div className="mb-2 text-[13px] font-bold">Throughput, last 6 months (t)</div>
                <GroupedBars data={["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m, i) => ({ label: m, ...Object.fromEntries(d.centres.slice(0, 4).map((c) => [c.id, c.throughput[i]])) }))} x="label" keys={d.centres.slice(0, 4).map((c, i) => ({ key: c.id, name: c.name.split(" ")[0], color: SERIES[i] }))} fmt={num} height={240} />
              </div>
            </div>
          )}
        </div>
      </Card>
      {edit && <VendorDialog id={edit} onClose={() => setEdit(null)} />}
      {review && <ReviewIndustry id={review} onClose={() => setReview(null)} />}
      {enlist && <EnlistDialog onClose={() => setEnlist(false)} />}
    </div>
  );
}

function VendorDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useData();
  const designate = useStore((s) => s.designateVendor);
  const i = d.industries.find((x) => x.id === id)!;
  return (
    <Modal open onClose={onClose} title={`Designated vendors · ${i.name}`}>
      <p className="mb-3 text-[12.5px] text-ink-3">Only designated vendors can receive recyclables from this industry; a handover to anyone else raises a compliance flag (FR-021).</p>
      <div className="space-y-2">{d.vendors.map((v) => <Checkbox key={v.id} label={`${v.name} — ${v.materials.join(", ")}`} checked={i.vendorIds.includes(v.id)} onChange={(e) => designate(i.id, v.id, e.target.checked)} />)}</div>
      <div className="mt-5 flex justify-end"><Button variant="primary" onClick={onClose}>Done</Button></div>
    </Modal>
  );
}

function ReviewIndustry({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useData();
  const decide = useStore((s) => s.decideIndustry);
  const wardMap = useWardMap();
  const i = d.industries.find((x) => x.id === id)!;
  const now = ts(d.clock);
  const incumbent = d.allocations.find((a) => a.wardId === i.wardId && a.category === "industrial" && !a.to);
  const psps = d.psps.filter((p) => { const st = licenceState(p, now, d.settings); return (st === "active" || st === "expiring") && p.categories.includes("industrial"); });
  const [psp, setPsp] = useState(incumbent?.pspId ?? psps[0]?.id ?? "");
  const [vs, setVs] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const vendors = d.vendors.filter((v) => licenceState(v, now, d.settings) === "active" || licenceState(v, now, d.settings) === "expiring");
  return (
    <Modal open onClose={onClose} title={`Enlistment · ${i.name}`} wide>
      <div className="grid gap-2 rounded-2xl bg-surface-2 p-4 text-[13px] sm:grid-cols-2">
        <div><span className="text-ink-3">Sector</span><div className="font-semibold">{i.sector}</div></div>
        <div><span className="text-ink-3">Ward</span><div className="font-semibold">{wardMap[i.wardId]?.name}</div></div>
        <div><span className="text-ink-3">Address</span><div className="font-semibold">{i.address}</div></div>
        <div><span className="text-ink-3">Contact</span><div className="font-semibold">{i.contact} · {i.phone}</div></div>
      </div>
      <p className="mt-3 text-[12.5px] text-ink-3">Approving creates the industrial premises (unverified, for Sanitation to verify and sticker), links the disposal PSP, and designates recyclables vendors.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={`Disposal PSP${incumbent ? " (ward's industrial PSP pre-selected)" : ""}`}><Select value={psp} onChange={(e) => setPsp(e.target.value)} options={psps.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Rejection reason (if rejecting)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <div className="mt-4 text-[13px] font-semibold">Designated vendors</div>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">{vendors.map((v) => <Checkbox key={v.id} label={`${v.name} — ${v.materials.join(", ")}`} checked={vs.includes(v.id)} onChange={(e) => setVs(e.target.checked ? [...vs, v.id] : vs.filter((x) => x !== v.id))} />)}</div>
      {err && <p className="mt-3 text-[12.5px] font-medium text-crit">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="danger" onClick={() => { const r = decide(id, false, { reason }); if (r.ok) onClose(); else setErr(r.error); }}>Reject</Button>
        <Button variant="primary" onClick={() => { const r = decide(id, true, { pspId: psp, vendorIds: vs }); if (r.ok) onClose(); else setErr(r.error); }}>Approve & enlist</Button>
      </div>
    </Modal>
  );
}

function EnlistDialog({ onClose }: { onClose: () => void }) {
  const d = useData();
  const enlist = useStore((s) => s.enlistIndustry);
  const now = ts(d.clock);
  const psps = d.psps.filter((p) => { const st = licenceState(p, now, d.settings); return (st === "active" || st === "expiring") && p.categories.includes("industrial"); });
  const vendors = d.vendors.filter((v) => licenceState(v, now, d.settings) === "active");
  const [f, setF] = useState({ name: "", sector: "Food & beverage", wardId: "", contact: "", email: "", phone: "", address: "", monthlyRecyclableKg: 2000, pspId: psps[0]?.id ?? "", vendorIds: [] as string[] });
  const [err, setErr] = useState("");
  const wardOpts = d.wards.map((w) => ({ value: w.id, label: `${w.name} (${d.lgas.find((l) => l.id === w.lgaId)?.name})` })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Modal open onClose={onClose} title="Enlist industry" wide>
      <p className="-mt-1 mb-4 text-[12.5px] text-ink-3">For companies the Commercial department brings on directly. Companies can also self-register at /register — those arrive in Enlistment requests.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Sector"><Input value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} /></Field>
        <Field label="Ward"><Select value={f.wardId} onChange={(e) => setF({ ...f, wardId: e.target.value, pspId: d.allocations.find((a) => a.wardId === e.target.value && a.category === "industrial" && !a.to)?.pspId ?? f.pspId })} options={[{ value: "", label: "Choose ward…" }, ...wardOpts]} /></Field>
        <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="Contact person (becomes portal admin)"><Input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></Field>
        <Field label="Contact email"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Contact phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Recyclables / month (kg)"><Input type="number" value={f.monthlyRecyclableKg} onChange={(e) => setF({ ...f, monthlyRecyclableKg: Number(e.target.value) })} /></Field>
        <Field label="Disposal PSP" className="sm:col-span-2"><Select value={f.pspId} onChange={(e) => setF({ ...f, pspId: e.target.value })} options={psps.map((p) => ({ value: p.id, label: p.name }))} /></Field>
      </div>
      <div className="mt-4 text-[13px] font-semibold">Designated vendors</div>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2">{vendors.map((v) => <Checkbox key={v.id} label={`${v.name} — ${v.materials.join(", ")}`} checked={f.vendorIds.includes(v.id)} onChange={(e) => setF({ ...f, vendorIds: e.target.checked ? [...f.vendorIds, v.id] : f.vendorIds.filter((x) => x !== v.id) })} />)}</div>
      {err && <p className="mt-3 text-[12.5px] font-medium text-crit">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { const r = enlist(f); if (r.ok) onClose(); else setErr(r.error); }}>Enlist</Button>
      </div>
    </Modal>
  );
}
