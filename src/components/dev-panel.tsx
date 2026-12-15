"use client";

import { Download, FastForward, FlaskConical, Pause, Play, QrCode, RotateCcw, TimerReset, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ROLE_META, ROLES } from "@/lib/catalog";
import { cx } from "@/lib/format";
import { COLLECTIONS } from "@/lib/sim";
import { partnerPersonas } from "@/lib/personas";
import { useMe, useNow, usePartner, useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
import { Button, Select } from "./ui";

const DEV = process.env.NEXT_PUBLIC_DEV_TOOLS !== "false";

/** Prototype-only panel: persona switch, live simulator, time travel, reset. */
export function DevPanel() {
  const [open, setOpen] = useState(false);
  const me = useMe();
  const staff = useStore((s) => s.staff);
  const lgas = useStore((s) => s.lgas);
  const login = useStore((s) => s.login);
  const live = useStore((s) => s.live);
  const setLive = useStore((s) => s.setLive);
  const speed = useStore((s) => s.speed);
  const setSpeed = useStore((s) => s.setSpeed);
  const advanceDays = useStore((s) => s.advanceDays);
  const reset = useStore((s) => s.reset);
  const premises = useStore((s) => s.premises);
  const now = useNow();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const partner = usePartner();
  const loginPartner = useStore((s) => s.loginPartner);
  const accounts = useStore((s) => s.accounts);
  const psps = useStore((s) => s.psps);
  const vendors = useStore((s) => s.vendors);
  const parents = useStore((s) => s.parents);
  const industries = useStore((s) => s.industries);
  const premisesAll = useStore((s) => s.premises);
  const bills = useStore((s) => s.bills);
  const partners = useMemo(() => partnerPersonas({ accounts, psps, vendors, parents, industries, premises: premisesAll, bills }), [accounts, psps, vendors, parents, industries, premisesAll, bills]);
  if (!DEV || (!me && !partner)) return null;
  const becomePartner = (id: string) => {
    loginPartner(id);
    router.push("/portal");
  };

  const become = (role: Role, id?: string) => {
    const u = id ? staff.find((s) => s.id === id) : staff.find((s) => s.role === role && s.status === "active");
    if (u) {
      login(u.id);
      router.push("/dashboard");
    }
  };
  const sameRole = me ? staff.filter((s) => s.role === me.role) : [];
  const run = (f: () => void) => {
    setBusy(true);
    setTimeout(() => {
      f();
      setBusy(false);
    }, 20);
  };
  const qr = premises.find((p) => p.status === "verified" && p.sticker && p.wardId === "abs-05") ?? premises.find((p) => p.sticker);

  return (
    <div className="no-print fixed right-4 bottom-4 z-50">
      {open ? (
        <div className="rise max-h-[85vh] w-[320px] overflow-y-auto rounded-2xl border border-line-strong bg-surface p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <FlaskConical className="size-4 text-sun" /> Prototype controls
            </div>
            <button onClick={() => setOpen(false)} className="text-ink-3 hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>

          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Active role</div>
          <div className="grid grid-cols-2 gap-1.5">
            {ROLES.map((r) => (
              <button
                key={r}
                onClick={() => become(r)}
                className={cx("rounded-lg border px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors", me?.role === r ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:bg-surface-2")}
              >
                {ROLE_META[r].short}
                <span className="block text-[10px] font-normal text-ink-3">{ROLE_META[r].dept}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 mb-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Partner portals</div>
          <div className="grid grid-cols-2 gap-1.5">
            {partners.map((p) => (
              <button key={p.key} onClick={() => becomePartner(p.accountId)} className={cx("rounded-lg border px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors", partner?.acc.id === p.accountId ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:bg-surface-2")}>
                {p.label}
              </button>
            ))}
          </div>
          {me && sameRole.length > 1 && (
            <div className="mt-2">
              <div className="mb-1 text-[11px] text-ink-3">{ROLE_META[me.role].wardLimited ? "Officer (sets ward scope)" : "Second user with this role (for dual approval)"}</div>
              <Select
                className="h-9 text-[12.5px]"
                value={me.id}
                onChange={(e) => become(me.role, e.target.value)}
                options={sameRole.map((s) => ({ value: s.id, label: `${s.name}${s.lgaIds.length ? ` — ${s.lgaIds.map((l) => lgas.find((x) => x.id === l)?.name).join(", ")}` : ""}` }))}
              />
            </div>
          )}

          <div className="mt-4 mb-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
            Live simulator <span className="font-normal normal-case">{format(now, "d MMM, HH:mm")}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant={live ? "danger" : "primary"} onClick={() => setLive(!live)}>
              {live ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} {live ? "Pause" : "Run live"}
            </Button>
            <Select className="h-8 flex-1 rounded-full text-[12px]" value={String(speed)} onChange={(e) => setSpeed(Number(e.target.value))} options={[{ value: "5", label: "5 min / tick" }, { value: "15", label: "15 min / tick" }, { value: "60", label: "1 hour / tick" }, { value: "180", label: "3 hours / tick" }]} />
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-ink-3">Every 2.6s the clock moves forward and the engine generates payments, webhooks, pickups, gate entries, complaints and cases — dashboards update live.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => run(() => advanceDays(1))}>
              <FastForward className="size-3.5" /> +1 day
            </Button>
            <Button size="sm" disabled={busy} onClick={() => run(() => advanceDays(7))}>
              <FastForward className="size-3.5" /> +7 days
            </Button>
          </div>

          <div className="mt-4 mb-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Resident side</div>
          {qr && (
            <Button size="sm" variant="secondary" onClick={() => window.open(`/qr/${qr.pid}`, "_blank")}>
              <QrCode className="size-3.5" /> Open a QR premises page
            </Button>
          )}

          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => armed() && run(reset)}>
              <RotateCcw className="size-3.5" /> Reset data
            </Button>
            <Button size="sm" variant="ghost" onClick={exportJson}>
              <Download className="size-3.5" /> Export JSON
            </Button>
          </div>
          {busy && (
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-ink-3">
              <TimerReset className="size-3.5 animate-spin" /> Simulating…
            </p>
          )}
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full border border-line-strong bg-surface py-2 pr-3.5 pl-2.5 text-[12px] font-medium shadow-lg hover:bg-surface-2">
          <FlaskConical className="size-4 text-sun" />
          {me ? ROLE_META[me.role].short : partner?.org.name.split(" ").slice(0, 2).join(" ")}
          {live && <span className="live-dot size-2 rounded-full bg-crit" />}
        </button>
      )}
    </div>
  );
}

let armedAt = 0;
function armed() {
  const now = Date.now();
  if (now - armedAt < 2500) return true;
  armedAt = now;
  const el = document.createElement("div");
  el.textContent = "Click “Reset data” again to regenerate the simulated dataset.";
  el.className = "fixed bottom-20 right-4 z-[60] rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-lg";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
  return false;
}
function exportJson() {
  const s = useStore.getState() as unknown as Record<string, unknown>;
  const data = Object.fromEntries([...COLLECTIONS, "settings", "clock"].map((k) => [k, s[k]]));
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `ogwama-prototype-${format(new Date(), "yyyyMMdd-HHmm")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
