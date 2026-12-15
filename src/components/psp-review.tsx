"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Checkbox, Field, Modal, Textarea } from "@/components/ui";
import { PSP_CHECKLIST } from "@/lib/catalog";
import { cx, fdate } from "@/lib/format";
import { useData } from "@/lib/hooks";
import { can } from "@/lib/rbac";
import { pspStats } from "@/lib/selectors";
import { useMe, useStaffMap, useStore } from "@/lib/store";

export function ReviewDialog({ pspId, onClose }: { pspId: string; onClose: () => void }) {
  const me = useMe()!;
  const d = useData();
  const staffMap = useStaffMap();
  const p = d.psps.find((x) => x.id === pspId)!;
  const a = p.application!;
  const verify = useStore((s) => s.verifyPsp);
  const decide = useStore((s) => s.decidePsp);
  const [list, setList] = useState<Record<string, boolean>>(a.checklist);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const run = (r: { ok: true } | { ok: false; error: string }, t: string) => setMsg(r.ok ? { ok: true, t } : { ok: false, t: r.error });
  const vehicles = d.vehicles.filter((v) => v.pspId === pspId);
  const scores = useMemo(() => {
    if (a.kind !== "renewal") return [];
    const now = new Date(d.clock);
    return [0, 1, 2, 3].map((i) => {
      const from = new Date(now.getFullYear(), now.getMonth() - 3 * (i + 1), 1);
      const to = new Date(now.getFullYear(), now.getMonth() - 3 * i, 0);
      return { label: `${from.toLocaleString("en", { month: "short" })}–${to.toLocaleString("en", { month: "short" })}`, s: pspStats(d, { from, to })[pspId] };
    }).reverse();
  }, [a.kind, d, pspId]);

  return (
    <Modal open onClose={onClose} title={`${a.kind === "renewal" ? "Licence renewal" : "Registration"} · ${p.name}`} wide>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <div className="mb-2 text-[12.5px] font-semibold text-ink-2">Uploaded documents (FR-010)</div>
          <ul className="space-y-1.5">
            {p.docs.map((x) => (
              <li key={x.type} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">
                <span>{x.label}</span>
                <Badge tone={x.status === "verified" ? "good" : x.status === "missing" ? "critical" : "info"}>{x.status}</Badge>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-[12px] text-ink-3">{vehicles.length} vehicles declared · settlement account {p.bank.name} {p.bank.account}</div>
          {scores.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-[12.5px] font-semibold text-ink-2">Last four scorecards (FR-142)</div>
              <div className="grid grid-cols-4 gap-2">
                {scores.map((x) => (
                  <div key={x.label} className="rounded-xl bg-surface-2 py-2 text-center">
                    <div className="text-[18px] font-bold tnum">{x.s.runs ? x.s.score : "—"}</div>
                    <div className="text-[10.5px] text-ink-3">{x.label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div>
          <div className="mb-2 text-[12.5px] font-semibold text-ink-2">Operations verification checklist (FR-012)</div>
          <div className="space-y-2">
            {PSP_CHECKLIST.map((c) => (
              <Checkbox key={c} label={c} checked={!!list[c]} disabled={!!a.verifiedBy || !can(me, "psp.verify")} onChange={(e) => setList({ ...list, [c]: e.target.checked })} />
            ))}
          </div>
          {a.verifiedBy && <p className="mt-3 text-[12px] text-good">Verified by {staffMap[a.verifiedBy]?.name} on {fdate(a.verifiedAt)}</p>}
          {can(me, "psp.verify") && !a.verifiedBy && (
            <Button className="mt-3" variant="primary" onClick={() => run(verify(pspId, list), "Verification recorded — sent to the Operations Director.")}>Complete verification</Button>
          )}
          {can(me, "psp.approve") && (
            <div className="mt-5 border-t border-line pt-4">
              <Field label="Decision note / reason">
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required for rejection; recorded with renewal decisions" />
              </Field>
              <div className="mt-3 flex gap-2">
                <Button variant="primary" onClick={() => run(decide(pspId, true, reason), "Licence approved. Fee receipt issued; status updated after verified payment (FR-014).")}>Approve licence</Button>
                <Button variant="danger" onClick={() => run(decide(pspId, false, reason), "Application rejected.")}>Reject</Button>
              </div>
            </div>
          )}
          {!can(me, "psp.verify") && !can(me, "psp.approve") && <p className="mt-4 text-[12px] text-ink-3">Read-only for your role.</p>}
          {msg && <p className={cx("mt-3 rounded-xl px-3.5 py-2.5 text-[12.5px]", msg.ok ? "bg-good-soft text-good" : "bg-crit-soft text-crit")}>{msg.t}</p>}
        </div>
      </div>
    </Modal>
  );
}

