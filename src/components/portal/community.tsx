"use client";

import { Banknote, Home, Link2, Megaphone, ScanLine, Search, ShieldAlert, Truck, Unlink, Users } from "lucide-react";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { CATEGORY_META, PARENT_META } from "@/lib/catalog";
import { cx, fdate, fdt, ftime, nairaK, num } from "@/lib/format";
import { useData } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { usePartner, useStore, useWardMap } from "@/lib/store";
import type { Category } from "@/lib/types";
import { Badge, Button, Card, CardHeader, Checkbox, Empty, Field, Input, Modal, Select, Table, Td, Textarea, Th } from "../ui";
import { MiniStat } from "../widgets";
import { Flash, PendingState, TeamTab } from "./common";

type Msg = { ok: boolean; t: string } | null;

export const parentTabs = (role: string) => [
  { value: "overview", label: "Overview" },
  { value: "premises", label: "Member premises" },
  { value: "payments", label: "Bulk payment" },
  { value: "notices", label: "Resident notices" },
  ...(role === "admin" ? [{ value: "team", label: "Team" }] : []),
];
export const gateTabs = (role: string) => [
  { value: "gate", label: "Gate entry" },
  { value: "log", label: "Today's log" },
  { value: "scavengers", label: "Scavengers" },
  ...(role === "admin" ? [{ value: "team", label: "Team" }] : []),
];

/* ── Estate / CDC / market association ─────────────────────────────── */
export function ParentPortal({ tab }: { tab: string }) {
  const me = usePartner()!;
  const d = useData();
  const wardMap = useWardMap();
  const pa = d.parents.find((x) => x.id === me.acc.orgId)!;
  const kids = useMemo(() => d.premises.filter((p) => p.parentId === pa.id && p.status !== "inactive"), [d.premises, pa.id]);
  const billsBy = useMemo(() => {
    const ids = new Set(kids.map((k) => k.id));
    const m: Record<string, { due: number; overdue: number; open: number }> = {};
    for (const b of d.bills) if (ids.has(b.premisesId) && b.status !== "paid") { const x = (m[b.premisesId] ??= { due: 0, overdue: 0, open: 0 }); x.due += b.amount; x.open++; if (b.status === "overdue") x.overdue++; }
    return m;
  }, [d.bills, kids]);
  if (pa.status === "pending" || pa.status === "rejected") {
    return (
      <PendingState title="Registration in review" rejected={pa.status === "rejected"} reason={pa.reason}
        steps={[
          { label: `${PARENT_META[pa.type]} registered`, done: true, note: `${wardMap[pa.wardId]?.name} · ${fdate(pa.appliedAt)}` },
          { label: "Operations confirms the entity and its boundary", done: false },
          { label: "Link member premises by property ID; bulk payment and notices unlock", done: false },
        ]} />
    );
  }
  const due = Object.values(billsBy).reduce((a, x) => a + x.due, 0);
  const paidUp = kids.filter((k) => !billsBy[k.id]).length;
  return (
    <>
      {tab === "overview" && (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 xl:col-span-12 xl:grid-cols-4">
            <MiniStat accent label="Member premises" value={kids.length} hint={`${num(kids.reduce((a, k) => a + k.units, 0))} units`} icon={<Home className="size-5" />} />
            <MiniStat label="Paid up" value={`${paidUp}/${kids.length}`} icon={<Banknote className="size-5" />} />
            <MiniStat label="Outstanding" value={nairaK(due)} hint={`${Object.values(billsBy).filter((x) => x.overdue).length} overdue`} icon={<ShieldAlert className="size-5" />} />
            <MiniStat label="Notices sent" value={d.notices.filter((n) => n.parentId === pa.id).length} icon={<Megaphone className="size-5" />} />
          </div>
          <Card className="xl:col-span-7">
            <CardHeader title={`${PARENT_META[pa.type]} · ${wardMap[pa.wardId]?.name}`} sub={pa.bulkPay ? "Bulk payment enabled — one transfer is split across member bills (FR-057)" : "Members pay individually; bulk payment not enabled"} />
            <div className="px-5 pb-5 text-[13px] text-ink-2">
              <p>Manager: <b className="text-ink">{pa.manager}</b> · {pa.phone}{pa.email && ` · ${pa.email}`}</p>
              <p className="mt-2">Pickups for member premises follow the ward’s published schedule. Residents still scan their own QR sticker to confirm or dispute a pickup.</p>
            </div>
          </Card>
          <Card className="xl:col-span-5">
            <CardHeader title="Members with most arrears" />
            <ul className="divide-y divide-line/70 px-5 pb-4 text-[13px]">
              {kids.filter((k) => billsBy[k.id]).sort((a, b) => billsBy[b.id].due - billsBy[a.id].due).slice(0, 6).map((k) => (
                <li key={k.id} className="flex items-center gap-3 py-2"><span className="flex-1"><b>{k.name}</b><span className="block text-[11.5px] text-ink-3">{k.pid} · {k.address}</span></span><span className="tnum font-semibold">{nairaK(billsBy[k.id].due)}</span></li>
              ))}
              {!Object.keys(billsBy).length && <li className="py-6 text-center text-ink-3">Everyone is paid up.</li>}
            </ul>
          </Card>
        </div>
      )}
      {tab === "premises" && <Members parentId={pa.id} kids={kids} billsBy={billsBy} />}
      {tab === "payments" && <BulkPay parentId={pa.id} bulk={pa.bulkPay} kids={kids} billsBy={billsBy} />}
      {tab === "notices" && <Notices parentId={pa.id} count={kids.length} />}
      {tab === "team" && <TeamTab roles={["member", "admin"]} />}
    </>
  );
}

function Members({ parentId, kids, billsBy }: { parentId: string; kids: ReturnType<typeof useData>["premises"]; billsBy: Record<string, { due: number; overdue: number; open: number }> }) {
  const link = useStore((s) => s.linkPremises);
  const unlink = useStore((s) => s.unlinkPremises);
  const [pid, setPid] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const rows = kids.filter((k) => !q || `${k.pid} ${k.name} ${k.address}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card>
      <CardHeader title="Member premises" sub="FR-043 · a premises belongs to one parent at a time; each link is dated. New buildings are enumerated by Sanitation first." />
      <div className="flex flex-wrap items-end gap-3 px-5 pb-3">
        <Field label="Link by property ID (from the QR sticker)"><div className="flex gap-2"><Input value={pid} onChange={(e) => setPid(e.target.value)} placeholder="OG-ABS05-00012" className="w-56 font-mono" /><Button variant="primary" onClick={() => { const r = link(parentId, pid); setMsg(r.ok ? { ok: true, t: `${pid.toUpperCase()} linked.` } : { ok: false, t: r.error }); if (r.ok) setPid(""); }}><Link2 className="size-4" /> Link</Button></div></Field>
        <div className="flex-1" />
        <div className="relative w-64"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" /><Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members" /></div>
      </div>
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Property ID</Th><Th>Occupant</Th><Th>Category</Th><Th className="text-right">Units</Th><Th>Linked since</Th><Th className="text-right">Outstanding</Th><Th /></tr></thead>
        <tbody>
          {rows.slice(0, 150).map((k) => (
            <tr key={k.id}>
              <Td className="font-mono text-[12.5px] font-semibold">{k.pid}</Td><Td>{k.name}<div className="text-[11.5px] text-ink-3">{k.address}</div></Td><Td>{CATEGORY_META[k.category].label}</Td><Td className="text-right tnum">{k.units}</Td>
              <Td>{fdate(k.parentSince ?? k.enumeratedAt)}</Td>
              <Td className={cx("text-right tnum", billsBy[k.id]?.overdue && "font-semibold text-crit")}>{billsBy[k.id] ? nairaK(billsBy[k.id].due) : "—"}</Td>
              <Td><Button size="sm" variant="ghost" onClick={() => { const r = unlink(k.id); setMsg(r.ok ? { ok: true, t: `${k.pid} unlinked — the link history is kept.` } : { ok: false, t: r.error }); }}><Unlink className="size-3.5" /> Unlink</Button></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!rows.length && <Empty title="No member premises" sub="Link premises using the property ID printed on each QR sticker." />}
    </Card>
  );
}

function BulkPay({ parentId, bulk, kids, billsBy }: { parentId: string; bulk: boolean; kids: ReturnType<typeof useData>["premises"]; billsBy: Record<string, { due: number; overdue: number; open: number }> }) {
  const d = useData();
  const pay = useStore((s) => s.bulkPay);
  const owing = kids.filter((k) => billsBy[k.id]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(owing.map((k) => k.id)));
  const selDue = owing.filter((k) => sel.has(k.id)).reduce((a, k) => a + billsBy[k.id].due, 0);
  const [amount, setAmount] = useState<number | "">("");
  const [msg, setMsg] = useState<Msg>(null);
  const kidIds = new Set(kids.map((k) => k.id));
  const history = d.payments.filter((p) => p.channel === "estate_bulk" && kidIds.has(p.premisesId));
  const runs = useMemo(() => {
    const m = new Map<string, { at: string; n: number; amt: number }>();
    for (const p of history) { const k = p.at.slice(0, 16); const x = m.get(k) ?? { at: p.at, n: 0, amt: 0 }; x.n++; x.amt += p.amount; m.set(k, x); }
    return [...m.values()].reverse().slice(0, 12);
  }, [history]);
  const unalloc = d.recon.filter((r) => r.kind === "unallocated_bulk" && r.ref.startsWith(d.parents.find((p) => p.id === parentId)?.name ?? "~"));
  if (!bulk) return <Card className="p-8"><Empty title="Bulk payment is not enabled" sub="Ask Operations to enable bulk payment for your entity. Members can still pay from their QR page." /></Card>;
  const amt = amount === "" ? selDue / 100 : amount;
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <Card className="xl:col-span-7">
        <CardHeader title="Pay for members" sub="FR-057 · one transfer is allocated to the selected members' bills, oldest first. Any remainder goes to Finance's review queue." />
        <div className="flex items-center gap-3 px-5 pb-2 text-[12.5px]"><Checkbox label={`Select all owing (${owing.length})`} checked={sel.size === owing.length && owing.length > 0} onChange={(e) => setSel(e.target.checked ? new Set(owing.map((k) => k.id)) : new Set())} /></div>
        <div className="max-h-[360px] overflow-y-auto">
          <Table>
            <thead><tr><Th /><Th>Member</Th><Th className="text-right">Bills</Th><Th className="text-right">Due</Th></tr></thead>
            <tbody>{owing.map((k) => <tr key={k.id}><Td><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={sel.has(k.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(k.id); else n.delete(k.id); setSel(n); }} /></Td><Td>{k.name}<div className="font-mono text-[11px] text-ink-3">{k.pid}</div></Td><Td className="text-right tnum">{billsBy[k.id].open}</Td><Td className="text-right tnum">{nairaK(billsBy[k.id].due)}</Td></tr>)}</tbody>
          </Table>
          {!owing.length && <Empty title="Nothing owing" />}
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-line px-5 py-4">
          <Field label="Amount to transfer (₦)"><Input type="number" value={amt} onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))} className="w-44" /></Field>
          <div className="pb-2 text-[12.5px] text-ink-3">Selected bills total {nairaK(selDue)}</div>
          <div className="flex-1" />
          <Button variant="primary" disabled={!owing.some((k) => sel.has(k.id))} onClick={() => { const r = pay(parentId, Number(amt), [...sel]); if (r.ok) { const [n, left] = (r.id ?? "0|0").split("|").map(Number); setMsg({ ok: true, t: `Payment verified — ${n} bills cleared${left ? `, ${nairaK(left)} sent to Finance review` : ""}.` }); setAmount(""); } else setMsg({ ok: false, t: r.error }); }}>Pay by bank transfer</Button>
        </div>
        <div className="px-5 pb-4"><Flash msg={msg} /></div>
      </Card>
      <Card className="xl:col-span-5">
        <CardHeader title="Bulk payment history" />
        <ul className="divide-y divide-line/70 px-5 pb-3 text-[13px]">
          {runs.map((r) => <li key={r.at} className="flex justify-between py-2"><span>{fdt(r.at)}<span className="block text-[11.5px] text-ink-3">{r.n} bills</span></span><b className="tnum">{nairaK(r.amt)}</b></li>)}
          {!runs.length && <li className="py-6 text-center text-ink-3">No bulk payments yet.</li>}
        </ul>
        {unalloc.length > 0 && <div className="mx-5 mb-5 rounded-xl bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{unalloc.filter((u) => u.status === "open").length} unallocated remainder(s) with Finance — {nairaK(unalloc.filter((u) => u.status === "open").reduce((a, u) => a + u.amount, 0))}</div>}
      </Card>
    </div>
  );
}

function Notices({ parentId, count }: { parentId: string; count: number }) {
  const d = useData();
  const send = useStore((s) => s.sendNotice);
  const [f, setF] = useState({ title: "", text: "", sms: true, whatsapp: true, email: false });
  const [msg, setMsg] = useState<Msg>(null);
  const list = d.notices.filter((n) => n.parentId === parentId);
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <Card className="xl:col-span-5">
        <CardHeader title="New notice" sub={`Goes to ${count} member premises · English, Yorùbá and Pidgin templates (FR-122)`} />
        <div className="space-y-3 px-5 pb-5">
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Change of pickup day" /></Field>
          <Field label="Message"><Textarea rows={4} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-4"><Checkbox label="SMS" checked={f.sms} onChange={(e) => setF({ ...f, sms: e.target.checked })} /><Checkbox label="WhatsApp" checked={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.checked })} /><Checkbox label="Email" checked={f.email} onChange={(e) => setF({ ...f, email: e.target.checked })} /></div>
          <Flash msg={msg} />
          <Button variant="primary" onClick={() => { const ch = (["sms", "whatsapp", "email"] as const).filter((c) => f[c]); const r = send(parentId, f.title, f.text, [...ch]); setMsg(r.ok ? { ok: true, t: `Sent to ${count} premises.` } : { ok: false, t: r.error }); if (r.ok) setF({ ...f, title: "", text: "" }); }}><Megaphone className="size-4" /> Send notice</Button>
        </div>
      </Card>
      <Card className="xl:col-span-7">
        <CardHeader title="Sent notices" />
        <ul className="divide-y divide-line/70 px-5 pb-4 text-[13px]">
          {list.map((n) => <li key={n.id} className="py-3"><div className="flex justify-between gap-3"><b>{n.title}</b><span className="text-[12px] text-ink-3">{fdt(n.at)}</span></div><p className="mt-0.5 text-ink-2">{n.text}</p><div className="mt-1 text-[11.5px] text-ink-3">{n.by} · {n.channels.join(", ")} · {n.reach} premises</div></li>)}
          {!list.length && <li className="py-8 text-center text-ink-3">No notices yet.</li>}
        </ul>
      </Card>
    </div>
  );
}

/* ── Dump-site gate ─────────────────────────────────────────────────── */
export function GatePortal({ tab }: { tab: string }) {
  const me = usePartner()!;
  const d = useData();
  const site = d.sites.find((s) => s.id === me.acc.orgId)!;
  const today = format(new Date(ts(d.clock)), "yyyy-MM-dd");
  const logs = useMemo(() => d.gateLogs.filter((g) => g.siteId === site.id && g.at.slice(0, 10) === today).slice().reverse(), [d.gateLogs, site.id, today]);
  const inT = logs.filter((g) => !g.refused).reduce((a, g) => a + g.weightT, 0);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MiniStat accent label="Tonnage today" value={`${inT.toFixed(1)}t`} hint={`capacity ${site.capacityT}t/day`} icon={<Truck className="size-5" />} />
        <MiniStat label="Vehicles in" value={logs.filter((g) => !g.refused && !g.correctionOf).length} icon={<ScanLine className="size-5" />} />
        <MiniStat label="Refused" value={logs.filter((g) => g.refused).length} icon={<ShieldAlert className="size-5" />} />
        <MiniStat label="Scavengers registered" value={d.scavengers.filter((s) => s.siteId === site.id).length} icon={<Users className="size-5" />} />
      </div>
      {tab === "gate" && <GateEntry siteId={site.id} weighbridge={site.weighbridge} hours={site.hours} />}
      {tab === "log" && <GateLogTab logs={logs} />}
      {tab === "scavengers" && <Scavengers siteId={site.id} />}
      {tab === "team" && <TeamTab roles={["gatekeeper", "admin"]} />}
    </>
  );
}

function GateEntry({ siteId, weighbridge, hours }: { siteId: string; weighbridge: boolean; hours: string }) {
  const me = usePartner()!;
  const d = useData();
  const logGate = useStore((s) => s.logGate);
  const [plate, setPlate] = useState("");
  const [load, setLoad] = useState<Category | "mixed">("residential");
  const [w, setW] = useState(6);
  const [msg, setMsg] = useState<Msg>(null);
  const key = plate.replace(/\s/g, "").toUpperCase();
  const v = key.length >= 4 ? d.vehicles.find((x) => x.plate.replace(/\s/g, "").toUpperCase() === key || x.tag === key) : undefined;
  const psp = v && d.psps.find((p) => p.id === v.pspId);
  const recent = d.vehicles.slice(0, 6);
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <Card className="xl:col-span-7">
        <CardHeader title="Log a vehicle" sub={`FR-101/102 · scan the gate tag or type the plate. Unregistered vehicles are refused and referred. Open ${hours}.`} />
        <div className="space-y-4 px-5 pb-5">
          <Field label="Plate or gate tag"><Input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="ABK-123XY or TAG-…" className="h-12 font-mono text-[16px]" autoFocus /></Field>
          {key.length >= 4 && (
            <div className={cx("rounded-2xl p-4 text-[13px]", v ? (v.inspection === "passed" ? "bg-good-soft" : "bg-warn-soft") : "bg-crit-soft")}>
              {v ? (
                <>
                  <div className="text-[15px] font-bold">{v.plate} · {psp?.name}</div>
                  <div className="text-ink-2">{v.type} · {v.capacityT}t · driver {v.driver} · inspection <b>{v.inspection}</b></div>
                  {psp?.licence.status === "suspended" && <div className="mt-1 font-semibold text-crit">PSP licence suspended — log and report to Operations.</div>}
                </>
              ) : (
                <div className="font-semibold text-crit">Not in the vehicle registry — entry will be refused and referred to Operations.</div>
              )}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Load category"><Select value={load} onChange={(e) => setLoad(e.target.value as Category | "mixed")} options={[...Object.entries(CATEGORY_META).map(([k, m]) => ({ value: k, label: m.label })), { value: "mixed", label: "Mixed" }]} /></Field>
            <Field label={weighbridge ? "Weighbridge net (t)" : "Estimated load (t) — no weighbridge"}><Input type="number" step="0.1" value={w} onChange={(e) => setW(Number(e.target.value))} /></Field>
          </div>
          <Flash msg={msg} />
          <Button variant="primary" className="w-full sm:w-auto" disabled={key.length < 4} onClick={() => { const r = logGate(siteId, plate, w, load, me.acc.name); setMsg(r.ok ? { ok: true, t: `${v?.plate} logged in · ${w}t ${load}.` } : { ok: false, t: r.error }); if (r.ok) setPlate(""); }}>{v ? "Log entry" : "Refuse & record"}</Button>
        </div>
      </Card>
      <Card className="xl:col-span-5">
        <CardHeader title="Try a registered plate" sub="Prototype helper" />
        <ul className="divide-y divide-line/70 px-5 pb-4 text-[13px]">{recent.map((x) => <li key={x.id}><button className="flex w-full justify-between py-2 text-left hover:text-brand-ink" onClick={() => setPlate(x.plate)}><span className="font-mono font-semibold">{x.plate}</span><span className="text-ink-3">{d.psps.find((p) => p.id === x.pspId)?.name}</span></button></li>)}</ul>
      </Card>
    </div>
  );
}

function GateLogTab({ logs }: { logs: ReturnType<typeof useData>["gateLogs"] }) {
  const d = useData();
  const correct = useStore((s) => s.gateCorrect);
  const [edit, setEdit] = useState<string | null>(null);
  const [w, setW] = useState(0);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <Card>
      <CardHeader title="Today's gate log" sub="Entries can't be deleted. A correction creates a linked entry with the difference (FR-102)." />
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Time</Th><Th>Plate</Th><Th>PSP</Th><Th>Load</Th><Th className="text-right">Weight</Th><Th>Gatekeeper</Th><Th /></tr></thead>
        <tbody>
          {logs.map((g) => (
            <tr key={g.id} className={cx(g.refused && "bg-crit-soft/30", g.correctionOf && "bg-warn-soft/40")}>
              <Td className="tnum">{ftime(g.at)}</Td><Td className="font-mono font-semibold">{g.plate}</Td><Td>{d.psps.find((p) => p.id === g.pspId)?.name ?? "—"}</Td><Td>{g.load}</Td>
              <Td className="text-right tnum">{g.refused ? <Badge tone="critical">Refused</Badge> : `${g.correctionOf ? (g.weightT > 0 ? "+" : "") : ""}${g.weightT.toFixed(1)}t`}</Td>
              <Td>{g.gatekeeper}{g.correctionOf && <span className="block text-[11px] text-warn">correction</span>}</Td>
              <Td>{!g.refused && !g.correctionOf && <Button size="sm" variant="ghost" onClick={() => { setEdit(g.id); setW(g.weightT); setReason(""); }}>Correct</Button>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!logs.length && <Empty title="No entries yet today" />}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title="Correct an entry">
          <div className="grid gap-3">
            <Field label="Correct weight (t)"><Input type="number" step="0.1" value={w} onChange={(e) => setW(Number(e.target.value))} /></Field>
            <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Weighbridge re-read" /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={() => { const r = correct(edit, w, reason); setMsg(r.ok ? { ok: true, t: "Correction recorded as a linked entry." } : { ok: false, t: r.error }); if (r.ok) setEdit(null); }}>Save correction</Button></div>
        </Modal>
      )}
    </Card>
  );
}

function Scavengers({ siteId }: { siteId: string }) {
  const d = useData();
  const reg = useStore((s) => s.registerScavenger);
  const seen = useStore((s) => s.scavengerSeen);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const list = d.scavengers.filter((s) => s.siteId === siteId).slice().reverse();
  const today = d.clock.slice(0, 10);
  return (
    <Card>
      <CardHeader title="Scavenger registry" sub="FR-105 · enumerate, issue an ID card, log daily presence. Restricted areas are enforced at the gate." />
      <div className="flex flex-wrap items-end gap-2 px-5 pb-3">
        <Field label="Register new scavenger"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="w-64" /></Field>
        <Button variant="primary" onClick={() => { const r = reg(siteId, name); setMsg(r.ok ? { ok: true, t: `ID ${r.id} issued to ${name}.` } : { ok: false, t: r.error }); if (r.ok) setName(""); }}>Issue ID</Button>
      </div>
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>ID</Th><Th>Name</Th><Th>Registered</Th><Th>Last seen</Th><Th /></tr></thead>
        <tbody>{list.map((s) => <tr key={s.id}><Td className="font-mono text-[12.5px] font-semibold">{s.idNo}</Td><Td>{s.name}</Td><Td>{fdate(s.registeredAt)}</Td><Td>{s.lastSeen.slice(0, 10) === today ? <Badge tone="good">Today {ftime(s.lastSeen)}</Badge> : fdate(s.lastSeen)}</Td><Td>{s.lastSeen.slice(0, 10) !== today && <Button size="sm" onClick={() => seen(s.id)}>Check in</Button>}</Td></tr>)}</tbody>
      </Table>
    </Card>
  );
}
