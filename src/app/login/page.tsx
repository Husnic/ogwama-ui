"use client";

import { ArrowRight, Banknote, BarChart3, Building2, Clock, Crown, Factory, Gavel, Home, Recycle, Scale, ShieldCheck, Store, Trash2, Truck, UserCog, Users, Navigation, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Brand } from "@/components/brand";
import { Button, Field, Input, Segmented } from "@/components/ui";
import { partnerPersonas, type PartnerPersona } from "@/lib/personas";
import { WardMap } from "@/components/ward-map";
import { ROLE_META } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

const P_ICON: Record<PartnerPersona["icon"], LucideIcon> = { truck: Truck, steering: Navigation, recycle: Recycle, factory: Factory, estate: Building2, cdc: Users, market: Store, gate: Trash2, clock: Clock };

const PERSONAS: { role: Role; icon: LucideIcon }[] = [
  { role: "EXECUTIVE", icon: Crown },
  { role: "OPS_DIRECTOR", icon: ShieldCheck },
  { role: "OPS_OFFICER", icon: Truck },
  { role: "FINANCE_OFFICER", icon: Banknote },
  { role: "FINANCE_APPROVER", icon: Scale },
  { role: "COMMERCIAL_OFFICER", icon: Factory },
  { role: "SANITATION_OFFICER", icon: Home },
  { role: "ENFORCEMENT_OFFICER", icon: Gavel },
  { role: "ENFORCEMENT_SUPERVISOR", icon: Gavel },
  { role: "RECYCLING_OFFICER", icon: Recycle },
  { role: "PLANNING_ANALYST", icon: BarChart3 },
  { role: "SUPER_ADMIN", icon: UserCog },
];

export default function LoginPage() {
  const staff = useStore((s) => s.staff);
  const wards = useStore((s) => s.wards);
  const premises = useStore((s) => s.premises);
  const psps = useStore((s) => s.psps);
  const clock = useStore((s) => s.clock);
  const login = useStore((s) => s.login);
  const loginPartner = useStore((s) => s.loginPartner);
  const accounts = useStore((s) => s.accounts);
  const vendors = useStore((s) => s.vendors);
  const parents = useStore((s) => s.parents);
  const industries = useStore((s) => s.industries);
  const premisesAll = useStore((s) => s.premises);
  const bills = useStore((s) => s.bills);
  const [mode, setMode] = useState<"staff" | "partner">("staff");
  const partners = useMemo(() => partnerPersonas({ accounts, psps, vendors, parents, industries, premises: premisesAll, bills }), [accounts, psps, vendors, parents, industries, premisesAll, bills]);
  const enterPartner = (id: string) => {
    loginPartner(id);
    router.replace("/portal");
  };
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);

  const live = useMemo(() => {
    const t = Date.parse(clock);
    return new Set(wards.filter((w) => w.liveFrom && Date.parse(w.liveFrom) <= t).map((w) => w.id));
  }, [wards, clock]);
  const colors = useMemo(() => Object.fromEntries(wards.map((w) => [w.id, live.has(w.id) ? (w.pilot ? "#159a3a" : "#f5c518") : "#ebe4d8"])), [wards, live]);

  const enter = (id: string) => {
    login(id);
    router.replace("/dashboard");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "partner") {
      const a = accounts.find((x) => x.email.toLowerCase() === email.trim().toLowerCase() && x.status === "active");
      if (!a) return setErr("No company account for that email. Register your company below, or ask your company admin to add you.");
      if (!otp) return setOtp(a.id);
      return enterPartner(a.id);
    }
    const u = staff.find((s) => s.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) return setErr("No staff account for that email. Accounts are issued by Admin — or continue as a demo persona below.");
    if (u.status !== "active") return setErr("This account is suspended. Contact Admin.");
    if (!otp) return setOtp(u.id);
    enter(u.id);
  };

  return (
    <div className="grid min-h-screen gap-3 p-3 lg:grid-cols-[1.05fr_1fr]">
      <section className="side-gradient relative hidden overflow-hidden rounded-[28px] p-10 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-[#fcd60d]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[420px] rounded-full bg-[#d42f1f]/25 blur-3xl" />
        <Brand tone="light" />
        <div className="relative mt-10">
          <h2 className="max-w-xl text-[40px] leading-[1.08] font-bold tracking-[-0.02em]">
            Every premises, every truckload, every naira — <span className="text-[#ffc94a]">traceable across Ogun State.</span>
          </h2>
          <p className="mt-4 max-w-md text-[15px] text-white/60">One channel for bills and split settlement, verified pickups, dump-site tonnage, complaints and enforcement — with live oversight for every department.</p>
        </div>
        <div className="relative mx-auto mt-auto w-full max-w-[540px] rounded-3xl bg-white/95 p-3 shadow-2xl">
          <WardMap compact colors={colors} selected={sel} onSelect={setSel} />
          <div className="mt-2 flex flex-wrap items-center gap-4 px-2 pb-1 text-[11.5px] text-ink-2">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[#159a3a]" />Pilot wards</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[#f5c518]" />Live on digital channel</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[#ebe4d8]" />Enumeration / rollout pending</span>
          </div>
        </div>
        <div className="relative mt-5 flex gap-8 text-[13px] text-white/55">
          <span><b className="block text-xl text-white">{live.size}/{wards.length}</b>wards live</span>
          <span><b className="block text-xl text-white">{premises.length.toLocaleString()}</b>premises enumerated</span>
          <span><b className="block text-xl text-white">{psps.filter((p) => p.licence.status !== "pending").length}</b>licensed PSPs</span>
        </div>
      </section>

      <section className="flex items-center justify-center rounded-[28px] bg-surface px-6 py-10">
        <div className="w-full max-w-[460px]">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <div className="mb-6"><Segmented value={mode} onChange={(v) => { setMode(v); setErr(""); setOtp(null); setEmail(""); }} options={[{ value: "staff", label: "Agency staff" }, { value: "partner", label: "Partners & companies" }]} /></div>
          <h1 className="text-[32px] font-bold tracking-[-0.02em]">{mode === "staff" ? "Staff sign in" : "Partner sign in"}</h1>
          <p className="mt-1 text-[15px] text-ink-2">{mode === "staff" ? "Email, password and a one-time code (MFA is required for staff)." : "PSPs, waste vendors, estates, CDCs, markets, industries and dump-site gates."}</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <Field label={mode === "staff" ? "Work email" : "Company account email"}>
              <Input type="email" value={email} onChange={(e) => (setEmail(e.target.value), setErr(""), setOtp(null))} placeholder={mode === "staff" ? "name@ogwama.og.gov.ng" : "you@company.com"} autoComplete="username" />
            </Field>
            <Field label="Password">
              <Input type="password" placeholder="••••••••" autoComplete="current-password" />
            </Field>
            {otp && (
              <Field label="One-time code" hint="Prototype: any 6 digits. Sent by SMS to the phone on file.">
                <Input inputMode="numeric" placeholder="000000" autoFocus />
              </Field>
            )}
            {err && <p className="rounded-xl bg-crit-soft px-3.5 py-2.5 text-[12.5px] text-crit">{err}</p>}
            <Button variant="primary" className="w-full" type="submit">
              {otp ? "Verify & sign in" : "Continue"} <ArrowRight className="size-4" />
            </Button>
          </form>

          <div className="my-7 flex items-center gap-3 text-[12px] font-medium text-ink-3">
            <span className="h-px flex-1 bg-line" /> Prototype · continue as <span className="h-px flex-1 bg-line" />
          </div>
          {mode === "partner" && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {partners.map((p) => {
                const Icon = P_ICON[p.icon];
                return (
                  <button key={p.key} type="button" onClick={() => enterPartner(p.accountId)} className="group flex flex-col items-start gap-2 rounded-2xl border border-line p-3 text-left transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[0_8px_20px_-12px_rgba(245,184,0,0.5)]">
                    <span className={`grid size-8 place-items-center rounded-full ${p.icon === "clock" ? "bg-surface-3 text-ink-2" : p.icon === "gate" ? "bg-ink text-white" : "bg-good-soft text-good"}`}><Icon className="size-4" /></span>
                    <span><span className="block text-[13px] font-bold text-ink">{p.label}</span><span className="block text-[11.5px] leading-snug text-ink-3">{p.blurb}</span></span>
                  </button>
                );
              })}
            </div>
          )}
          {mode === "partner" && (
            <Link href="/register" className="mt-4 flex items-center justify-between rounded-2xl bg-brand-tint px-4 py-3.5 text-[13.5px] ring-1 ring-brand/30 ring-inset hover:bg-brand-soft">
              <span><b>New to OGWAMA?</b> <span className="text-ink-2">Register as a PSP, waste vendor, industry, estate or CDC.</span></span>
              <ArrowRight className="size-4 shrink-0 text-brand-ink" />
            </Link>
          )}
          {mode === "staff" && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PERSONAS.map(({ role, icon: Icon }) => {
              const p = staff.find((s) => s.role === role && s.status === "active");
              return (
                <button
                  key={role}
                  type="button"
                  disabled={!p}
                  onClick={() => p && enter(p.id)}
                  className="group flex flex-col items-start gap-2 rounded-2xl border border-line p-3 text-left transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[0_8px_20px_-12px_rgba(245,184,0,0.5)]"
                >
                  <span className={`grid size-8 place-items-center rounded-full ${role === "EXECUTIVE" || role === "OPS_DIRECTOR" ? "bg-ink text-white" : ROLE_META[role].dept === "Finance" ? "bg-gold-soft text-gold-ink" : "bg-brand-soft text-brand-ink"}`}>
                    <Icon className="size-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-bold text-ink">{ROLE_META[role].short}</span>
                    <span className="block text-[11.5px] leading-snug text-ink-3">{ROLE_META[role].blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>}
          <p className="mt-8 text-center text-[11.5px] text-ink-3">Ogun State Waste Management Agency · prototype with simulated data — all names are fictional</p>
        </div>
      </section>
    </div>
  );
}
