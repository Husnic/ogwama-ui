"use client";

import { ArrowLeft, ArrowRight, Building2, CheckCircle2, Factory, Paperclip, Recycle, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Brand } from "@/components/brand";
import { Button, Card, Checkbox, Field, Input, Select } from "@/components/ui";
import { CATEGORIES, CATEGORY_META, PARENT_META, PSP_DOCS } from "@/lib/catalog";
import { cx } from "@/lib/format";
import { MANDATORY_DOCS, useStore, type Registration } from "@/lib/store";
import type { Category, ParentType } from "@/lib/types";

type Kind = Registration["kind"];
const KINDS: { kind: Kind; label: string; blurb: string; icon: LucideIcon; steps: string }[] = [
  { kind: "psp", label: "Private sector participant (PSP)", blurb: "Collect waste in allocated wards and get settled automatically.", icon: Truck, steps: "Documents → Operations verification & vehicle inspection → Director approval → licence fee" },
  { kind: "vendor", label: "Waste vendor", blurb: "Buy recyclables from industries that designate you.", icon: Recycle, steps: "Documents → Commercial review & equipment check → licence" },
  { kind: "industry", label: "Industry / company", blurb: "Enlist your factory for invoicing, PSP service and recyclables compliance.", icon: Factory, steps: "Company details → Commercial review & site visit → PSP allocated, vendors designated" },
  { kind: "parent", label: "Estate, CDC or market association", blurb: "Manage member premises, pay in bulk, send resident notices.", icon: Building2, steps: "Registration → Operations confirms the entity → link premises by property ID" },
];
const MATERIALS = ["PET", "HDPE", "Cartons", "Scrap metal", "Glass", "Aluminium cans", "Paper", "Pallets"];
const SECTORS = ["Food & beverage", "Plastics", "Paints & coatings", "Steel & metals", "Packaging", "Pharmaceuticals", "Building materials", "Textiles", "Glass & containers", "Other"];
const PHONE = /^0[789][01]\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function RegisterPage() {
  const router = useRouter();
  const register = useStore((s) => s.register);
  const wards = useStore((s) => s.wards);
  const lgas = useStore((s) => s.lgas);
  const [kind, setKind] = useState<Kind | null>(null);
  const [f, setF] = useState<Registration>({ kind: "psp", org: "", contact: "", email: "", phone: "", address: "", categories: ["residential"], materials: [], docs: [], parentType: "estate", bulkPay: true, units: 40, monthlyKg: 2000, sector: SECTORS[0] });
  const [err, setErr] = useState("");
  const set = (p: Partial<Registration>) => (setF({ ...f, ...p }), setErr(""));
  const wardOpts = useMemo(() => wards.map((w) => ({ value: w.id, label: `${w.name} (${lgas.find((l) => l.id === w.lgaId)?.name})` })).sort((a, b) => a.label.localeCompare(b.label)), [wards, lgas]);
  const meta = KINDS.find((k) => k.kind === kind);
  const docs = kind === "psp" ? PSP_DOCS : PSP_DOCS.filter((d) => ["cac", "tax", "insurance", "hse"].includes(d.type));
  const mandatory = kind === "psp" ? MANDATORY_DOCS : ["cac", "tax"];

  const submit = () => {
    if (!PHONE.test(f.phone.trim())) return setErr("Enter an 11-digit Nigerian phone number, e.g. 08031234567.");
    if (!EMAIL.test(f.email.trim())) return setErr("Enter a valid email address.");
    const r = register({ ...f, kind: kind! });
    if (!r.ok) return setErr(r.error);
    router.replace("/portal");
  };

  return (
    <div className="min-h-screen">
      <header className="side-gradient text-white">
        <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-4 py-5 sm:px-6">
          <Brand tone="light" compact />
          <div className="flex-1" />
          <Link href="/login" className="text-[13px] text-white/70 hover:text-white">Already registered? Sign in</Link>
        </div>
        <div className="mx-auto max-w-[1080px] px-4 pt-4 pb-10 sm:px-6">
          <h1 className="text-[30px] font-bold tracking-[-0.02em] sm:text-[36px]">Register with OGWAMA</h1>
          <p className="mt-1 max-w-2xl text-[14.5px] text-white/65">Online registration for companies and community bodies. You can track your application in the partner portal as soon as you submit.</p>
        </div>
        <div className="logo-stripe h-[3px]" />
      </header>
      <main className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6">
        {!kind ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {KINDS.map((k) => (
              <button key={k.kind} type="button" onClick={() => { setKind(k.kind); setF({ ...f, kind: k.kind, docs: [] }); }} className="group rounded-[var(--radius-card)] border border-line bg-surface p-5 text-left transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-[0_12px_28px_-16px_rgba(245,184,0,0.7)]">
                <span className="grid size-11 place-items-center rounded-full bg-brand-soft text-brand-ink"><k.icon className="size-5" /></span>
                <div className="mt-3 text-[17px] font-bold">{k.label}</div>
                <p className="mt-1 text-[13px] text-ink-2">{k.blurb}</p>
                <p className="mt-3 text-[11.5px] text-ink-3">{k.steps}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-ink">Start <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
              </button>
            ))}
          </div>
        ) : (
          <Card className="p-5 sm:p-7">
            <button type="button" onClick={() => setKind(null)} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink"><ArrowLeft className="size-4" /> Change type</button>
            <h2 className="text-[22px] font-bold tracking-tight">{meta!.label}</h2>
            <p className="mt-1 text-[13px] text-ink-3">{meta!.steps}</p>

            <Section title={kind === "parent" ? "Entity" : "Company"}>
              {kind === "parent" && <Field label="Type"><Select value={f.parentType} onChange={(e) => set({ parentType: e.target.value as ParentType })} options={Object.entries(PARENT_META).map(([v, l]) => ({ value: v, label: l }))} /></Field>}
              <Field label={kind === "parent" ? "Name" : "Registered company name"}><Input value={f.org} onChange={(e) => set({ org: e.target.value })} /></Field>
              {(kind === "psp" || kind === "vendor") && <Field label="CAC registration number"><Input value={f.cac ?? ""} onChange={(e) => set({ cac: e.target.value })} placeholder="RC 1234567" /></Field>}
              {kind === "psp" && <Field label="Tax ID (TIN)"><Input value={f.tin ?? ""} onChange={(e) => set({ tin: e.target.value })} /></Field>}
              {kind === "industry" && <Field label="Sector"><Select value={f.sector} onChange={(e) => set({ sector: e.target.value })} options={SECTORS.map((x) => ({ value: x, label: x }))} /></Field>}
              <Field label="Address"><Input value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
              {kind === "psp" && <Field label="Base LGA (yard / depot)"><Select value={f.lgaBase ?? ""} onChange={(e) => set({ lgaBase: e.target.value })} options={[{ value: "", label: "Choose…" }, ...lgas.map((l) => ({ value: l.id, label: l.name }))]} /></Field>}
              {(kind === "industry" || kind === "parent") && <Field label="Ward"><Select value={f.wardId ?? ""} onChange={(e) => set({ wardId: e.target.value })} options={[{ value: "", label: "Choose ward…" }, ...wardOpts]} /></Field>}
              {kind === "industry" && <Field label="Recyclables generated per month (kg, estimate)"><Input type="number" value={f.monthlyKg} onChange={(e) => set({ monthlyKg: Number(e.target.value) })} /></Field>}
              {kind === "parent" && <Field label="Approx. member premises / stalls"><Input type="number" value={f.units} onChange={(e) => set({ units: Number(e.target.value) })} /></Field>}
            </Section>

            {kind === "psp" && (
              <Section title="Service categories">
                <div className="flex flex-wrap gap-1.5 md:col-span-2">{CATEGORIES.map((c: Category) => <Pill key={c} on={!!f.categories?.includes(c)} onClick={() => set({ categories: f.categories?.includes(c) ? f.categories.filter((x) => x !== c) : [...(f.categories ?? []), c] })}>{CATEGORY_META[c].label}</Pill>)}</div>
              </Section>
            )}
            {kind === "vendor" && (
              <Section title="Materials you buy">
                <div className="flex flex-wrap gap-1.5 md:col-span-2">{MATERIALS.map((m) => <Pill key={m} on={!!f.materials?.includes(m)} onClick={() => set({ materials: f.materials?.includes(m) ? f.materials.filter((x) => x !== m) : [...(f.materials ?? []), m] })}>{m}</Pill>)}</div>
              </Section>
            )}

            <Section title="Admin contact" sub="This person becomes the company admin and can add other users later (FR-003).">
              <Field label="Full name"><Input value={f.contact} onChange={(e) => set({ contact: e.target.value })} /></Field>
              <Field label="Email (sign-in)"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
              <Field label="Phone (one-time codes)"><Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="080…" inputMode="tel" /></Field>
            </Section>

            {(kind === "psp" || kind === "parent") && (
              <Section title={kind === "psp" ? "Settlement account" : "Bulk payment"} sub={kind === "psp" ? "PSP share is paid here automatically; Finance verifies the account." : "Pay members' bills with one transfer (FR-057)."}>
                {kind === "parent" && <div className="md:col-span-2"><Checkbox label="Enable bulk payment for member premises" checked={!!f.bulkPay} onChange={(e) => set({ bulkPay: e.target.checked })} /></div>}
                <Field label="Bank"><Input value={f.bankName ?? ""} onChange={(e) => set({ bankName: e.target.value })} /></Field>
                {kind === "psp" && <Field label="Account number"><Input value={f.account ?? ""} onChange={(e) => set({ account: e.target.value })} inputMode="numeric" /></Field>}
              </Section>
            )}

            {(kind === "psp" || kind === "vendor") && (
              <Section title="Documents" sub="Missing mandatory documents block submission (FR-010). Each upload is stored with its type and date.">
                {docs.map((d) => {
                  const on = f.docs?.includes(d.type);
                  return (
                    <button key={d.type} type="button" onClick={() => set({ docs: on ? f.docs!.filter((x) => x !== d.type) : [...(f.docs ?? []), d.type] })} className={cx("flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-[13px]", on ? "border-good/40 bg-good-soft" : "border-line-strong border-dashed")}>
                      {on ? <CheckCircle2 className="size-4 text-good" /> : <Paperclip className="size-4 text-ink-3" />}
                      <span className="flex-1"><b>{d.label}</b>{mandatory.includes(d.type) && <span className="text-crit"> *</span>}<span className="block text-[11.5px] text-ink-3">{on ? `${d.type}.pdf attached` : "Click to attach (PDF / image)"}</span></span>
                    </button>
                  );
                })}
              </Section>
            )}

            {err && <p className="mt-5 rounded-xl bg-crit-soft px-3.5 py-2.5 text-[12.5px] text-crit">{err}</p>}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-[12px] text-ink-3">By submitting you confirm the details are accurate. OGWAMA may verify them with CAC and FIRS.</p>
              <Button variant="primary" onClick={submit}>Submit registration <ArrowRight className="size-4" /></Button>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="mb-3"><div className="text-[14px] font-bold">{title}</div>{sub && <div className="text-[12px] text-ink-3">{sub}</div>}</div>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </div>
  );
}
function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cx("rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset", on ? "bg-brand text-on-brand ring-brand" : "text-ink-2 ring-line-strong hover:bg-surface-2")}>{children}</button>;
}
