"use client";

import { Copy, Home, Plus, QrCode, Search, ShieldCheck, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Forbidden } from "@/components/guard";
import { StatusBadge } from "@/components/panels";
import { Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { PinPicker } from "@/components/pin-picker";
import { MiniStat } from "@/components/widgets";
import { CATEGORIES, CATEGORY_META, PARENT_META, PREMISES_STATUS } from "@/lib/catalog";
import { downloadCsv } from "@/lib/csv";
import { cx, fdate, num, pct } from "@/lib/format";
import { M_PER_UNIT } from "@/lib/geo";
import { useData, usePeriod, useQueryParam, useScope } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { wardStats } from "@/lib/selectors";
import { useLgaMap, useMe, useStaffMap, useStore, useWardMap } from "@/lib/store";
import type { Category } from "@/lib/types";

type Tab = "register" | "enumeration" | "duplicates" | "parents";
const PAGE = 50;

export default function PremisesPage() {
  const me = useMe()!;
  const d = useData();
  const { scope, lgas } = useScope();
  const [tabQ, setTabQ] = useQueryParam("tab");
  const tab = (tabQ as Tab) || "register";
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const [q, setQ] = useState("");
  const [lga, setLga] = useState("");
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [newOpen, setNewOpen] = useState(false);
  const mine = useMemo(() => d.premises.filter((p) => !scope || scope.has(p.wardId)), [d.premises, scope]);
  const rows = useMemo(() => {
    const qq = q.toLowerCase();
    return mine.filter((p) => (!lga || wardMap[p.wardId]?.lgaId === lga) && (!cat || p.category === cat) && (!status || p.status === status) && (!qq || `${p.pid} ${p.name} ${p.address} ${p.phone} ${p.owner?.name ?? ""} ${p.owner?.phone ?? ""} ${p.owner?.email ?? ""}`.toLowerCase().includes(qq)));
  }, [mine, q, lga, cat, status, wardMap]);
  if (!can(me, "premises.view")) return <Forbidden what="the premises register" />;

  const dupes = mine.filter((p) => p.status === "duplicate_review");
  const verified = mine.filter((p) => p.status === "verified").length;
  const stickers = mine.filter((p) => p.sticker?.status === "active").length;
  const est = d.wards.filter((w) => !scope || scope.has(w.id)).reduce((a, w) => a + w.estPremises, 0);

  return (
    <div className="rise">
      <PageHeader
        eyebrow="M05 · Premises registry & enumeration"
        title="Premises register"
        sub={`Every premises has a never-reused property ID, GPS pin, ward, category, parent entity and assigned PSP${lgas ? ` · your LGAs: ${lgas.map((l) => lgaMap[l]?.name).join(", ")}` : ""}.`}
        right={
          <>
            {can(me, "reports.export") && <Button onClick={() => downloadCsv("premises.csv", ["Property ID", "Name", "Category", "Ward", "LGA", "Address", "Postcode", "Lat", "Lon", "Units", "Status", "Parent", "Occupant phone", "Owner", "Owner phone", "Owner email", "Bill to"], rows.map((p) => [p.pid, p.name, p.category, wardMap[p.wardId]?.name, lgaMap[wardMap[p.wardId]?.lgaId]?.name, p.address, p.postcode, p.gps[0], p.gps[1], p.units, p.status, d.parents.find((x) => x.id === p.parentId)?.name ?? "", p.phone, p.owner?.name ?? "", p.owner?.phone ?? "", p.owner?.email ?? "", p.owner?.billTo ?? "occupant"]))}><Upload className="size-4 rotate-180" /> Export CSV</Button>}
            {can(me, "premises.enumerate") && <Button variant="primary" onClick={() => setNewOpen(true)}><Plus className="size-4" /> Enumerate premises</Button>}
          </>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat accent label="Premises enumerated" value={num(mine.filter((p) => p.status !== "inactive").length)} hint={`${pct(mine.length / Math.max(1, est))} of estimate`} icon={<Home className="size-5" />} />
        <MiniStat label="Verified" value={num(verified)} hint={pct(verified / Math.max(1, mine.length))} icon={<ShieldCheck className="size-5" />} onClick={() => (setStatus("verified"), setTabQ("register"))} />
        <MiniStat label="QR stickers live" value={num(stickers)} icon={<QrCode className="size-5" />} />
        <MiniStat label="Duplicate review queue" value={dupes.length} icon={<Copy className="size-5" />} onClick={() => setTabQ("duplicates")} active={tab === "duplicates"} />
      </div>
      <Card>
        <div className="px-5 pt-5">
          <Tabs value={tab} onChange={(v) => setTabQ(v)} tabs={[{ value: "register", label: "Register", count: rows.length }, { value: "enumeration", label: "Enumeration progress" }, { value: "duplicates", label: "Duplicates", count: dupes.length }, { value: "parents", label: "Estates, CDCs & markets", count: d.parents.filter((p) => p.status === "pending").length || d.parents.length }]} />
        </div>
        {tab === "register" && (
          <>
            <div className="flex flex-wrap gap-2 px-5 pt-4 pb-3">
              <div className="relative w-72">
                <Search className="absolute top-3 left-3 size-4 text-ink-3" />
                <Input className="pl-9" placeholder="Property ID, name, address, phone" value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} />
              </div>
              {!lgas && <Select className="w-44" value={lga} onChange={(e) => (setLga(e.target.value), setPage(0))} options={[{ value: "", label: "All LGAs" }, ...d.lgas.map((l) => ({ value: l.id, label: l.name }))]} />}
              <Select className="w-40" value={cat} onChange={(e) => (setCat(e.target.value), setPage(0))} options={[{ value: "", label: "All categories" }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_META[c].label }))]} />
              <Select className="w-44" value={status} onChange={(e) => (setStatus(e.target.value), setPage(0))} options={[{ value: "", label: "All statuses" }, ...Object.entries(PREMISES_STATUS).map(([k, v]) => ({ value: k, label: v.label }))]} />
            </div>
            <Table>
              <thead><tr><Th>Property ID</Th><Th>Occupant / business</Th><Th>Category</Th><Th>Ward</Th><Th>Parent</Th><Th className="text-right">Units</Th><Th>Status</Th><Th>Sticker</Th></tr></thead>
              <tbody>
                {rows.slice(page * PAGE, page * PAGE + PAGE).map((p) => (
                  <tr key={p.id} className="hover:bg-surface-2/60">
                    <Td><Link href={`/premises/${p.id}`} className="font-mono text-[12.5px] font-semibold text-ink hover:text-brand-ink">{p.pid}</Link></Td>
                    <Td><div className="font-medium">{p.name}</div><div className="text-[11.5px] text-ink-3">{p.address}</div></Td>
                    <Td><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: CATEGORY_META[p.category].color }} />{CATEGORY_META[p.category].label}</span>{p.field && <Badge className="ml-1.5" tone="warning">field</Badge>}</Td>
                    <Td>{wardMap[p.wardId]?.name}<div className="text-[11.5px] text-ink-3">{lgaMap[wardMap[p.wardId]?.lgaId]?.name}</div></Td>
                    <Td className="text-ink-2">{d.parents.find((x) => x.id === p.parentId)?.name ?? "—"}</Td>
                    <Td className="text-right tnum">{p.units}</Td>
                    <Td><StatusBadge meta={PREMISES_STATUS} value={p.status} /></Td>
                    <Td className="text-ink-3">{p.sticker ? p.sticker.batch : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between px-5 py-3 text-[12.5px] text-ink-3">
              <span>{num(rows.length)} premises · page {page + 1} of {Math.max(1, Math.ceil(rows.length / PAGE))}</span>
              <div className="flex gap-2">
                <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="sm" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
        {tab === "enumeration" && <Enumeration />}
        {tab === "duplicates" && <Duplicates />}
        {tab === "parents" && <Parents />}
      </Card>
      {newOpen && <EnumerateDialog onClose={() => setNewOpen(false)} />}
    </div>
  );
}

function Enumeration() {
  const d = useData();
  const { scope } = useScope();
  const { period } = usePeriod("month");
  const ws = useMemo(() => wardStats(d, period), [d, period]);
  const wardMap = useWardMap();
  const lgaMap = useLgaMap();
  const [sort, setSort] = useState<"enum" | "name">("enum");
  const rows = Object.values(ws).filter((s) => !scope || scope.has(s.wardId)).sort((a, b) => (sort === "enum" ? a.enumeration - b.enumeration : wardMap[a.wardId].name.localeCompare(wardMap[b.wardId].name)));
  const outreach = d.outreach.filter((o) => !scope || scope.has(o.wardId));
  return (
    <>
      <p className="px-5 pt-4 text-[12.5px] text-ink-3">FR-046 · enumerated, verified and unverified premises by ward against the planning estimate. Outreach visits logged: {num(outreach.length)} ({num(outreach.reduce((a, o) => a + o.reached, 0))} residents reached).</p>
      <Table className="mt-3">
        <thead><tr><Th onClick={() => setSort("name")} active={sort === "name"}>Ward</Th><Th>LGA</Th><Th>Rollout</Th><Th className="text-right">Estimate</Th><Th className="text-right">Enumerated</Th><Th className="text-right">Verified</Th><Th className="text-right">Unverified</Th><Th className="text-right">Dupes</Th><Th onClick={() => setSort("enum")} active={sort === "enum"} dir="asc">Progress</Th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.wardId}>
              <Td className="font-medium">{wardMap[s.wardId].name} <span className="text-ink-3">{wardMap[s.wardId].code}</span></Td>
              <Td className="text-ink-2">{lgaMap[wardMap[s.wardId].lgaId]?.name}</Td>
              <Td>{wardMap[s.wardId].pilot ? <Badge tone="warning">Pilot</Badge> : s.live ? <Badge tone="good">Live</Badge> : <Badge>Pending</Badge>}</Td>
              <Td className="text-right tnum">{s.est}</Td><Td className="text-right tnum">{s.premises}</Td><Td className="text-right tnum">{s.verified}</Td><Td className="text-right tnum">{s.unverified}</Td><Td className="text-right tnum">{s.dupes}</Td>
              <Td className="w-48"><div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"><div className={cx("h-full rounded-full", s.enumeration >= 0.95 ? "bg-brand" : s.enumeration >= 0.5 ? "bg-gold" : "bg-sun")} style={{ width: `${s.enumeration * 100}%` }} /></div><span className="w-10 text-right text-[12px] tnum">{pct(s.enumeration)}</span></div></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

function Duplicates() {
  const me = useMe()!;
  const d = useData();
  const { scope } = useScope();
  const resolve = useStore((s) => s.resolveDuplicate);
  const wardMap = useWardMap();
  const staffMap = useStaffMap();
  const rows = d.premises.filter((p) => p.status === "duplicate_review" && (!scope || scope.has(p.wardId)));
  return (
    <div className="space-y-3 p-5">
      <p className="text-[12.5px] text-ink-3">FR-042 · flagged when a new record matches an existing one on address or name within {d.settings.duplicateRadiusM} m of its GPS pin.</p>
      {rows.map((p) => {
        const o = d.premises.find((x) => x.id === p.duplicateOf);
        const dist = o ? Math.round(Math.hypot(o.xy[0] - p.xy[0], o.xy[1] - p.xy[1]) * M_PER_UNIT) : 0;
        return (
          <div key={p.id} className="grid gap-3 rounded-2xl border border-line p-4 md:grid-cols-[1fr_1fr_auto]">
            {[["New record", p], ["Existing record", o]].map(([label, x]) => x && typeof x === "object" && (
              <div key={label as string} className="text-[12.5px]">
                <div className="text-[11px] font-semibold text-ink-3 uppercase">{label as string}</div>
                <div className="font-mono font-semibold">{x.pid}</div>
                <div>{x.name} · {x.address}</div>
                <div className="text-ink-3">{wardMap[x.wardId]?.name} · enumerated {fdate(x.enumeratedAt)} by {staffMap[x.enumeratedBy]?.name ?? "officer"}</div>
              </div>
            ))}
            <div className="flex flex-col items-end justify-between gap-2">
              <Badge tone="warning">{dist} m apart</Badge>
              {can(me, "premises.verify") && (
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => resolve(p.id, true)}>Merge</Button>
                  <Button size="sm" onClick={() => resolve(p.id, false)}>Keep both</Button>
                </div>
              )}
            </div>
          </div>
        );
      })}
      {!rows.length && <p className="py-10 text-center text-[13px] text-ink-3">Merge queue is empty.</p>}
    </div>
  );
}

function Parents() {
  const d = useData();
  const wardMap = useWardMap();
  const counts = useMemo(() => {
    const m: Record<string, { n: number; paid: number; bills: number }> = {};
    const prem = new Map(d.premises.map((p) => [p.id, p.parentId]));
    for (const p of d.premises) if (p.parentId) (m[p.parentId] ??= { n: 0, paid: 0, bills: 0 }).n++;
    for (const b of d.bills) {
      const par = prem.get(b.premisesId);
      if (!par) continue;
      m[par].bills++;
      if (b.status === "paid") m[par].paid++;
    }
    return m;
  }, [d.premises, d.bills]);
  const me = useMe()!;
  const decide = useStore((s) => s.decideParent);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [rej, setRej] = useState<Record<string, string>>({});
  const pending = d.parents.filter((p) => p.status === "pending");
  return (
    <>
    {pending.length > 0 && (
      <div className="mx-5 mt-4 rounded-2xl border border-brand/40 bg-brand-tint p-4">
        <div className="mb-1 text-[13px] font-bold">Registrations awaiting approval ({pending.length})</div>
        <p className="mb-2 text-[12px] text-ink-3">Self-registered through the partner portal. Approve to let them link premises, pay in bulk and send notices.</p>
        {msg && <p className={cx("mb-2 text-[12.5px]", msg.ok ? "text-good" : "text-crit")}>{msg.t}</p>}
        {pending.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 border-t border-brand/20 py-2.5 text-[13px]">
            <span className="flex-1"><b>{p.name}</b> · {PARENT_META[p.type]} · {wardMap[p.wardId]?.name}<span className="block text-[11.5px] text-ink-3">{p.manager} · {p.phone} · {p.email} · {p.bulkPay ? "bulk payment requested" : "individual payment"} · {fdate(p.appliedAt)}</span></span>
            {can(me, "premises.verify") && <>
              <Button size="sm" variant="primary" onClick={() => { const r = decide(p.id, true, ""); setMsg(r.ok ? { ok: true, t: `${p.name} approved.` } : { ok: false, t: r.error }); }}>Approve</Button>
              <Input className="h-8 w-44 text-[12.5px]" placeholder="Reason if rejecting" value={rej[p.id] ?? ""} onChange={(e) => setRej({ ...rej, [p.id]: e.target.value })} />
              <Button size="sm" variant="danger" onClick={() => { const r = decide(p.id, false, rej[p.id] ?? ""); setMsg(r.ok ? { ok: true, t: `${p.name} rejected.` } : { ok: false, t: r.error }); }}>Reject</Button>
            </>}
          </div>
        ))}
      </div>
    )}
    <Table className="mt-4">
      <thead><tr><Th>Parent entity</Th><Th>Type</Th><Th>Ward</Th><Th>Manager</Th><Th className="text-right">Child premises</Th><Th className="text-right">Bills paid</Th><Th>Bulk payment</Th></tr></thead>
      <tbody>
        {d.parents.filter((p) => !p.status || p.status === "active").map((p) => (
          <tr key={p.id}>
            <Td className="font-semibold">{p.name}</Td><Td>{PARENT_META[p.type]}</Td><Td>{wardMap[p.wardId]?.name}</Td><Td>{p.manager}<div className="text-[11.5px] text-ink-3">{p.phone}</div></Td>
            <Td className="text-right tnum">{counts[p.id]?.n ?? 0}</Td>
            <Td className="text-right tnum">{counts[p.id]?.bills ? pct(counts[p.id].paid / counts[p.id].bills) : "—"}</Td>
            <Td>{p.bulkPay ? <Badge tone="good">One payment → allocated to children</Badge> : <Badge>Individual</Badge>}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
    </>
  );
}

const PHONE = /^0[789][01]\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const Err = ({ children }: { children: ReactNode }) => <span className="mt-1 block text-[11.5px] font-medium text-crit">{children}</span>;
function Section({ title, sub, right, children }: { title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div><div className="text-[13.5px] font-bold">{title}</div>{sub && <div className="text-[12px] text-ink-3">{sub}</div>}</div>
        {right}
      </div>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </div>
  );
}

function EnumerateDialog({ onClose }: { onClose: () => void }) {
  const d = useData();
  const { scope } = useScope();
  const enumerate = useStore((s) => s.enumerate);
  const lgaMap = useLgaMap();
  const wards = d.wards.filter((w) => !scope || scope.has(w.id));
  const [f, setF] = useState({ wardId: wards[0]?.id ?? "", category: "residential" as Category, name: "", address: "", units: 1, phone: "", parentId: "", xy: null as [number, number] | null });
  const [o, setO] = useState({ occupies: true, name: "", phone: "", email: "", billTo: "occupant" as "occupant" | "owner" });
  const inWard = useMemo(() => d.premises.filter((p) => p.wardId === f.wardId && p.status !== "inactive").map((p) => ({ id: p.id, xy: p.xy, label: `${p.pid} · ${p.name} · ${p.address}` })), [d.premises, f.wardId]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string; id?: string } | null>(null);
  const parents = d.parents.filter((p) => p.wardId === f.wardId);
  const bad = { phone: !!f.phone && !PHONE.test(f.phone.trim()), ownerPhone: !o.occupies && !!o.phone && !PHONE.test(o.phone.trim()), email: !!o.email && !EMAIL.test(o.email.trim()) };
  const ready = !!f.xy && !!f.name.trim() && !!f.address.trim() && PHONE.test(f.phone.trim()) && !bad.email && (o.occupies || (!!o.name.trim() && PHONE.test(o.phone.trim())));
  return (
    <Modal open onClose={onClose} title="Enumerate premises" wide>
      <p className="-mt-1 mb-4 text-[12.5px] text-ink-3">Mirrors the offline field app (FR-041): drop the pin on the building (or take a device GPS fix), then capture details. Address lookup via the national postcode system (FR-048). Duplicate detection runs on save against premises within {d.settings.duplicateRadiusM} m.</p>
      <PinPicker wardId={f.wardId} value={f.xy} allowed={scope} dots={inWard} radiusM={d.settings.duplicateRadiusM} onChange={(xy, wardId) => setF((s) => ({ ...s, xy, wardId, parentId: wardId === s.wardId ? s.parentId : "" }))} />
      <Section title="Premises">
        <Field label="Ward"><Select value={f.wardId} onChange={(e) => setF({ ...f, wardId: e.target.value, parentId: "", xy: null })} options={wards.map((w) => ({ value: w.id, label: `${w.name} (${lgaMap[w.lgaId]?.name})` }))} /></Field>
        <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Category })} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_META[c].label }))} /></Field>
        <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="House no., street" /></Field>
        <Field label="Units (households / shops / stalls)"><Input type="number" min={1} value={f.units} onChange={(e) => setF({ ...f, units: Math.max(1, Number(e.target.value)) })} /></Field>
        <Field label="Parent entity (optional)"><Select value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })} options={[{ value: "", label: "None" }, ...parents.map((p) => ({ value: p.id, label: p.name }))]} /></Field>
      </Section>
      <Section title="Occupant" sub="Person or business using the premises — receives bills, OTP and reminders by default.">
        <Field label="Occupant / business name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="080…" inputMode="tel" />{bad.phone && <Err>Use an 11-digit Nigerian number, e.g. 08031234567</Err>}</Field>
      </Section>
      <Section title="Owner / landlord" sub="Fallback contact for arrears and enforcement — matters most for rented compounds and absentee landlords." right={<Checkbox label="Occupant is the owner" checked={o.occupies} onChange={(e) => setO({ ...o, occupies: e.target.checked, billTo: e.target.checked ? "occupant" : o.billTo })} />}>
        {!o.occupies && (
          <>
            <Field label="Owner full name"><Input value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} /></Field>
            <Field label="Owner phone"><Input value={o.phone} onChange={(e) => setO({ ...o, phone: e.target.value })} placeholder="080…" inputMode="tel" />{bad.ownerPhone && <Err>Use an 11-digit Nigerian number</Err>}</Field>
          </>
        )}
        <Field label={o.occupies ? "Email (optional)" : "Owner email (optional)"}><Input type="email" value={o.email} onChange={(e) => setO({ ...o, email: e.target.value })} placeholder="name@example.com" />{bad.email && <Err>Check the email address</Err>}</Field>
        {!o.occupies && <Field label="Send bills to"><Select value={o.billTo} onChange={(e) => setO({ ...o, billTo: e.target.value as "occupant" | "owner" })} options={[{ value: "occupant", label: "Occupant (tenant pays)" }, { value: "owner", label: "Owner (landlord pays)" }]} /></Field>}
      </Section>
      {msg && <p className={cx("mt-4 rounded-xl px-3.5 py-2.5 text-[12.5px]", msg.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{msg.t} {msg.id && <Link className="font-semibold underline" href={`/premises/${msg.id}`}>Open record</Link>}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button
          variant="primary"
          disabled={!ready}
          title={!f.xy ? "Drop the location pin first" : !ready ? "Complete the required details" : undefined}
          onClick={() => {
            const owner = o.occupies
              ? { name: f.name.trim(), phone: f.phone.trim(), email: o.email.trim() || undefined, occupies: true, billTo: "occupant" as const }
              : { name: o.name.trim(), phone: o.phone.trim(), email: o.email.trim() || undefined, occupies: false, billTo: o.billTo };
            const r = enumerate({ ...f, xy: f.xy ?? undefined, owner });
            if (!r.ok) return setMsg({ ok: false, t: r.error });
            const p = useStore.getState().premises.find((x) => x.id === r.id);
            setMsg({ ok: p?.status !== "duplicate_review", t: p?.status === "duplicate_review" ? `Saved as ${p.pid} but flagged as a possible duplicate — sent to the merge queue.` : `Saved as ${p?.pid} (unverified). GPS ${p?.gps.join(", ")}.`, id: r.id });
          }}
        >
          Save record
        </Button>
      </div>
    </Modal>
  );
}
