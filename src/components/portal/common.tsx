"use client";

import { CheckCircle2, Clock, UserPlus, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LICENCE_META } from "@/lib/catalog";
import { cx, fdate, nairaK } from "@/lib/format";
import { useData } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { licenceState, usePartner, useStore } from "@/lib/store";
import type { AccountRole } from "@/lib/types";
import { StatusBadge } from "../panels";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Table, Td, Th } from "../ui";
import { ROLE_LABEL } from "./shell";

export function Flash({ msg }: { msg: { ok: boolean; t: string } | null }) {
  if (!msg) return null;
  return <p className={cx("rounded-xl px-3.5 py-2.5 text-[12.5px]", msg.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{msg.t}</p>;
}

/** Shown instead of the portal while OGWAMA reviews a self-registration. */
export function PendingState({ title, steps, rejected, reason }: { title: string; steps: { label: string; done: boolean; note?: string }[]; rejected?: boolean; reason?: string }) {
  return (
    <Card className="mx-auto max-w-2xl p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <span className={cx("grid size-11 shrink-0 place-items-center rounded-full", rejected ? "bg-crit-soft text-crit" : "bg-brand-soft text-brand-ink")}>{rejected ? <XCircle className="size-5" /> : <Clock className="size-5" />}</span>
        <div>
          <h2 className="text-[20px] font-bold tracking-tight">{rejected ? "Application not approved" : title}</h2>
          <p className="mt-1 text-[13.5px] text-ink-2">{rejected ? `Reason: ${reason || "not given"}. You can correct the issue and register again.` : "OGWAMA is reviewing your submission. You'll get an SMS and email at each step — this page updates as it moves."}</p>
        </div>
      </div>
      <ol className="mt-6 space-y-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start gap-3">
            <span className={cx("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold", s.done ? "bg-good text-white" : "bg-surface-3 text-ink-3")}>{s.done ? <CheckCircle2 className="size-3.5" /> : i + 1}</span>
            <div className="text-[13.5px]">
              <div className={cx("font-semibold", !s.done && "text-ink-2")}>{s.label}</div>
              {s.note && <div className="text-[12px] text-ink-3">{s.note}</div>}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Licence status + renewal with online fee payment (FR-013/014, FR-020). */
export function LicenceCard({ licence, fee, onRenew, canRenew, kindLabel, extra }: { licence: { no: string; status: string; expiresAt: string; paidAt?: string }; fee: number; onRenew: () => { ok: boolean; error?: string }; canRenew: boolean; kindLabel: string; extra?: ReactNode }) {
  const d = useData();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pay, setPay] = useState(false);
  const st = licenceState({ licence }, ts(d.clock), d.settings);
  const left = Math.round((ts(licence.expiresAt) - ts(d.clock)) / 864e5);
  return (
    <Card>
      <CardHeader title={`${kindLabel} licence`} sub="Annual · reminders at 60, 30 and 7 days · suspended after the grace period" right={<StatusBadge meta={LICENCE_META} value={st} />} />
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
        <div><div className="text-[12px] text-ink-3">Licence no.</div><div className="font-mono text-[13.5px] font-semibold">{licence.no}</div></div>
        <div><div className="text-[12px] text-ink-3">Expires</div><div className="text-[13.5px] font-semibold">{fdate(licence.expiresAt)} <span className={cx("font-normal", left < 0 ? "text-crit" : left <= 60 ? "text-warn" : "text-ink-3")}>({left < 0 ? `${-left} days ago` : `${left} days`})</span></div></div>
        <div><div className="text-[12px] text-ink-3">Annual fee</div><div className="text-[13.5px] font-semibold">{nairaK(fee)}</div></div>
        {extra && <div className="sm:col-span-3">{extra}</div>}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          {canRenew ? <Button variant="primary" onClick={() => setPay(true)}>Renew & pay {nairaK(fee)}</Button> : <span className="text-[12.5px] text-ink-3">Only the company admin can renew the licence.</span>}
          <Flash msg={msg} />
        </div>
      </div>
      {pay && (
        <Modal open onClose={() => setPay(false)} title="Pay licence renewal">
          <p className="text-[13px] text-ink-2">Paid through the agency payment provider. The licence updates automatically once the provider confirms payment (FR-014) — no upload of receipts.</p>
          <div className="my-4 rounded-2xl bg-surface-2 p-4 text-[13px]">
            <div className="flex justify-between"><span className="text-ink-3">Renewal fee</span><b>{nairaK(fee)}</b></div>
            <div className="flex justify-between"><span className="text-ink-3">New expiry</span><b>{fdate(new Date(Math.max(ts(d.clock), ts(licence.expiresAt)) + 365 * 864e5).toISOString())}</b></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPay(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { const r = onRenew(); setMsg(r.ok ? { ok: true, t: "Payment verified — licence renewed." } : { ok: false, t: r.error ?? "Failed" }); setPay(false); }}>Pay with card / transfer</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

/** Company sub-users (FR-003): admin adds/removes; sub-users cannot change licence details. */
export function TeamTab({ roles }: { roles: AccountRole[] }) {
  const me = usePartner()!;
  const accounts = useStore((s) => s.accounts);
  const add = useStore((s) => s.addAccount);
  const remove = useStore((s) => s.removeAccount);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", role: roles[0] });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const team = accounts.filter((a) => a.orgId === me.acc.orgId && a.kind === me.acc.kind && a.status === "active");
  const admin = me.acc.role === "admin";
  return (
    <Card>
      <CardHeader title="Team" sub="Company admin adds and removes users. Staff users and drivers cannot change licence or bank details." right={admin && <Button variant="primary" size="sm" onClick={() => setOpen(true)}><UserPlus className="size-3.5" /> Add user</Button>} />
      <div className="px-5"><Flash msg={msg} /></div>
      <Table>
        <thead><tr><Th>Name</Th><Th>Email</Th><Th>Phone</Th><Th>Role</Th><Th>Added</Th><Th /></tr></thead>
        <tbody>
          {team.map((a) => (
            <tr key={a.id}>
              <Td className="font-semibold">{a.name}{a.id === me.acc.id && <span className="font-normal text-ink-3"> (you)</span>}</Td><Td>{a.email}</Td><Td>{a.phone}</Td>
              <Td><Badge tone={a.role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[a.role]}</Badge></Td><Td>{fdate(a.addedAt)}</Td>
              <Td>{admin && a.id !== me.acc.id && <Button size="sm" variant="danger" onClick={() => { const r = remove(a.id); setMsg(r.ok ? { ok: true, t: `${a.name} removed.` } : { ok: false, t: r.error }); }}>Remove</Button>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="Add user">
          <div className="grid gap-3">
            <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AccountRole })} options={roles.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { const r = add(f); if (r.ok) { setOpen(false); setMsg({ ok: true, t: `${f.name} added — they'll get an email invite.` }); setF({ name: "", email: "", phone: "", role: roles[0] }); } else setMsg({ ok: false, t: r.error }); }}>Add user</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
