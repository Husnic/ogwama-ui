"use client";

import { CheckCircle2, CreditCard, MessageSquareWarning, ShieldCheck, ThumbsDown, ThumbsUp, Truck } from "lucide-react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, Field, Select, Textarea } from "@/components/ui";
import { CATEGORY_META, COMPLAINT_META } from "@/lib/catalog";
import { feeLines } from "@/lib/fees";
import { cx, fdate, ftime, nairaK } from "@/lib/format";
import { activeAllocations } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { useData } from "@/lib/hooks";
import type { Channel, ComplaintType } from "@/lib/types";

/* M08 Resident portal — the page a QR sticker opens (no login; short-lived token in production). */
const T = {
  en: { bill: "Current bill", pay: "Pay now", paid: "All bills paid — thank you!", last: "Last pickup", next: "Next pickup", confirm: "Did the truck come?", yes: "Yes, it came", no: "No / dispute", complain: "Report a problem", lang: "English" },
  yo: { bill: "Owo ìsìn lọ́wọ́lọ́wọ́", pay: "San owó báyìí", paid: "Gbogbo owó ti san — ẹ ṣé!", last: "Ìgbà tí wọ́n kó kẹ́yìn", next: "Ìgbà tí wọ́n máa kó", confirm: "Ṣé ọkọ̀ dé?", yes: "Bẹ́ẹ̀ni, ó dé", no: "Rárá / ẹ̀sùn", complain: "Fi ẹ̀sùn sílẹ̀", lang: "Yorùbá" },
  pcm: { bill: "Your bill now", pay: "Pay now", paid: "You don pay everything — thank you!", last: "Last time dem carry dirty", next: "Next time dem go come", confirm: "Truck come?", yes: "Yes, e come", no: "E no come", complain: "Report wahala", lang: "Pidgin" },
};
type Lang = keyof typeof T;

export default function ResidentPage() {
  const { pid } = useParams<{ pid: string }>();
  const d = useData();
  const pay = useStore((s) => s.residentPay);
  const confirm = useStore((s) => s.residentConfirm);
  const logComplaint = useStore((s) => s.logComplaint);
  const [lang, setLang] = useState<Lang>("en");
  const [channel, setChannel] = useState<Channel>("transfer");
  const [step, setStep] = useState<"idle" | "review" | "done">("idle");
  const [conf, setConf] = useState<"" | "yes" | "no">("");
  const [cType, setCType] = useState<ComplaintType>("missed_pickup");
  const [cText, setCText] = useState("");
  const [ref, setRef] = useState("");
  const t = T[lang];
  const p = d.premises.find((x) => x.pid === decodeURIComponent(pid));
  const runs = useMemo(() => (p ? d.runs.filter((r) => r.wardId === p.wardId && r.category === p.category) : []), [d.runs, p]);
  if (!p) return <div className="grid min-h-screen place-items-center p-6 text-center text-ink-2">Sticker not recognised. Call 0800-OGWAMA.</div>;
  const ward = d.wards.find((w) => w.id === p.wardId)!;
  const alloc = activeAllocations(d).get(`${p.wardId}|${p.category}`);
  const psp = d.psps.find((x) => x.id === alloc?.pspId);
  const open = d.bills.filter((b) => b.premisesId === p.id && b.status !== "paid");
  const owed = open.reduce((a, b) => a + b.amount, 0);
  const fee = feeLines(owed, d.settings, { waived: !!p.waiver && d.settings.waivers[p.waiver] });
  const last = [...runs].reverse().find((r) => r.status !== "scheduled");
  const now = new Date(d.clock);
  let next: Date | null = null;
  if (alloc) for (let i = 0; i < 8 && !next; i++) { const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, alloc.window[0]); if (alloc.days.includes(day.getDay()) && day > now) next = day; }
  const lastPay = d.payments.filter((x) => x.premisesId === p.id).slice(-1)[0];

  return (
    <div className="min-h-screen bg-canvas pb-10">
      <div className="side-gradient px-5 pt-6 pb-16 text-white">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <div className="flex items-center gap-2"><Image src="/brand/ogwama-mark.png" alt="" width={30} height={32} /><span className="text-[18px] font-black">OGWAMA</span></div>
          <select className="rounded-full bg-white/10 px-3 py-1 text-[12px]" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{(Object.keys(T) as Lang[]).map((l) => <option key={l} value={l} className="text-ink">{T[l].lang}</option>)}</select>
        </div>
        <div className="mx-auto mt-6 max-w-md">
          <div className="font-mono text-[13px] text-white/60">{p.pid}</div>
          <div className="text-[22px] font-bold">{p.name}</div>
          <div className="text-[13px] text-white/60">{p.address} · {ward.name}</div>
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11.5px]"><ShieldCheck className="size-3.5" /> Verified premises · {CATEGORY_META[p.category].label} · {psp?.name ?? "PSP pending"}</div>
        </div>
      </div>
      <div className="mx-auto -mt-10 max-w-md space-y-3 px-4">
        <div className="rounded-3xl bg-surface p-5 shadow-lg">
          <div className="text-[12.5px] text-ink-3">{t.bill}</div>
          {owed ? (
            <>
              <div className="text-[34px] font-bold tnum">{nairaK(owed)}</div>
              <div className="text-[12px] text-ink-3">{open.map((b) => `${b.period}${b.status === "overdue" ? " (overdue)" : ""}`).join(", ")}</div>
              {step === "idle" && <Button variant="primary" className="mt-4 w-full" onClick={() => setStep("review")}><CreditCard className="size-4" /> {t.pay}</Button>}
              {step === "review" && (
                <div className="mt-4 space-y-3">
                  <Field label="Pay with"><Select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} options={[{ value: "transfer", label: "Bank transfer (virtual account)" }, { value: "card", label: "Card" }, { value: "ussd", label: "USSD *347*88#" }, { value: "mobile_money", label: "Mobile money" }]} /></Field>
                  <div className="rounded-2xl bg-surface-2 p-3.5 text-[13px]">
                    <div className="flex justify-between"><span>Bill</span><span className="tnum">{nairaK(fee.bill)}</span></div>
                    <div className="flex justify-between"><span>E-service charge (1%, max {nairaK(d.settings.eChargeCap)}){p.waiver && " — waived"}</span><span className="tnum">{nairaK(fee.eCharge)}</span></div>
                    <div className="flex justify-between"><span>Provider fee</span><span className="tnum">{nairaK(fee.providerFee)}</span></div>
                    <div className="mt-1 flex justify-between border-t border-line pt-1 font-bold"><span>Total</span><span className="tnum">{nairaK(fee.total)}</span></div>
                  </div>
                  <Button variant="primary" className="w-full" onClick={() => { const r = pay(p.id, channel); if (r.ok) setStep("done"); }}>Confirm {nairaK(fee.total)}</Button>
                  <p className="text-center text-[11px] text-ink-3">Fees are shown before you pay and printed on your receipt (FR-072).</p>
                </div>
              )}
            </>
          ) : (
            <div className="mt-1 flex items-center gap-2 text-[16px] font-bold text-good"><CheckCircle2 className="size-5" /> {t.paid}</div>
          )}
          {step === "done" && <p className="mt-3 rounded-xl bg-good-soft px-3 py-2 text-[12.5px] text-good">Payment confirmed by the provider webhook. Receipt sent by SMS. The agency and your PSP were paid automatically.</p>}
          {!owed && lastPay && <p className="mt-2 text-[12px] text-ink-3">Last payment {fdate(lastPay.at)} · ref {lastPay.ref}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-3xl bg-surface p-4">
            <div className="flex items-center gap-1.5 text-[12px] text-ink-3"><Truck className="size-3.5" /> {t.last}</div>
            <div className="mt-1 text-[15px] font-bold">{last ? fdate(last.date, "EEE d MMM") : "—"}</div>
            <div className={cx("text-[12px]", last?.status === "missed" ? "text-crit" : "text-ink-3")}>{last ? (last.status === "missed" ? "Missed" : `at ${ftime(last.confirmedAt)}`) : ""}</div>
          </div>
          <div className="rounded-3xl bg-surface p-4">
            <div className="flex items-center gap-1.5 text-[12px] text-ink-3"><Truck className="size-3.5" /> {t.next}</div>
            <div className="mt-1 text-[15px] font-bold">{next ? fdate(next.toISOString(), "EEE d MMM") : "—"}</div>
            <div className="text-[12px] text-ink-3">{alloc ? `${alloc.window[0]}:00–${alloc.window[1]}:00` : ""}</div>
          </div>
        </div>

        {last && last.status !== "missed" && (
          <div className="rounded-3xl bg-surface p-5">
            <div className="text-[14px] font-bold">{t.confirm}</div>
            <div className="text-[12px] text-ink-3">{fdate(last.date, "EEE d MMM")} · within {d.settings.disputeWindowH}h window</div>
            {conf ? (
              <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">{conf === "yes" ? "Thanks — your confirmation counts towards your PSP’s scorecard." : "Dispute opened. Operations will review driver GPS and photos."}</p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button onClick={() => { confirm(last.id, p.id, true); setConf("yes"); }}><ThumbsUp className="size-4" /> {t.yes}</Button>
                <Button variant="danger" onClick={() => { confirm(last.id, p.id, false, "Resident says truck did not come"); setConf("no"); }}><ThumbsDown className="size-4" /> {t.no}</Button>
              </div>
            )}
          </div>
        )}

        <div className="rounded-3xl bg-surface p-5">
          <div className="flex items-center gap-1.5 text-[14px] font-bold"><MessageSquareWarning className="size-4" /> {t.complain}</div>
          {ref ? (
            <p className="mt-3 rounded-xl bg-good-soft px-3 py-2 text-[12.5px] text-good">Received. Tracking reference <b>{ref}</b>. You’ll get status updates by SMS.</p>
          ) : (
            <div className="mt-3 space-y-3">
              <Select value={cType} onChange={(e) => setCType(e.target.value as ComplaintType)} options={Object.entries(COMPLAINT_META).map(([k, v]) => ({ value: k, label: v.label }))} />
              <Textarea value={cText} onChange={(e) => setCText(e.target.value)} placeholder="What happened?" />
              <Button className="w-full" disabled={!cText} onClick={() => { const id = logComplaint({ type: cType, channel: "qr", wardId: p.wardId, premisesId: p.id, text: cText, anonymous: false }); setRef(useStore.getState().complaints.find((c) => c.id === id)?.ref ?? ""); }}>Send</Button>
            </div>
          )}
        </div>
        <p className="px-2 text-center text-[11px] text-ink-3">You only see this premises’ information (FR-083). USSD *347*88# for feature phones. Prototype — simulated data.</p>
      </div>
    </div>
  );
}
