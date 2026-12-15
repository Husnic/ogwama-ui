"use client";

import { ArrowRight, Banknote, CircleAlert, Gavel, MessageSquareWarning, Radio, Truck, Wallet, Warehouse } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { cx, ftime, pct } from "@/lib/format";
import type { Kpis } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { FeedItem } from "@/lib/types";
import { Badge } from "./ui";

const FEED_ICON: Record<FeedItem["kind"], typeof Wallet> = { payment: Wallet, pickup: Truck, gate: Warehouse, complaint: MessageSquareWarning, case: Gavel, settlement: Banknote, webhook: Radio };
const FEED_COLOR: Record<FeedItem["kind"], string> = { payment: "bg-brand-soft text-brand-ink", pickup: "bg-info-soft text-info", gate: "bg-sun-soft text-sun", complaint: "bg-crit-soft text-crit", case: "bg-surface-3 text-ink-2", settlement: "bg-gold-soft text-gold-ink", webhook: "bg-surface-3 text-ink-2" };

/** Real-time event stream produced by the simulator (payments, webhooks, pickups, gate, complaints). */
export function LiveFeed({ wardScope, limit = 9 }: { wardScope?: Set<string> | null; limit?: number }) {
  const feed = useStore((s) => s.feed);
  const live = useStore((s) => s.live);
  const items = useMemo(() => feed.filter((f) => !wardScope || !f.wardId || wardScope.has(f.wardId)).slice(0, limit), [feed, wardScope, limit]);
  if (!items.length)
    return (
      <div className="px-5 pt-2 pb-6 text-[12.5px] text-ink-3">
        {live ? "Waiting for events…" : (
          <>
            Turn on <b className="text-ink-2">Run live</b> in the prototype controls (bottom-right) to stream payments, webhooks, pickups, gate entries and complaints as they happen.
          </>
        )}
      </div>
    );
  return (
    <ul className="space-y-0.5 px-3 pb-3">
      {items.map((f) => {
        const Icon = FEED_ICON[f.kind];
        return (
          <li key={f.id} className="flash-in flex items-start gap-3 rounded-xl px-2 py-2 text-[12.5px]">
            <span className={cx("grid size-7 shrink-0 place-items-center rounded-full", FEED_COLOR[f.kind])}>
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 text-ink-2">{f.text}</span>
            <span className="shrink-0 text-[11px] text-ink-3 tnum">{ftime(f.at)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** §1.5 success measures with targets. */
export function SuccessMeasures({ k, pilotEnumeration, settleDays, renewalsOnline }: { k: Kpis; pilotEnumeration: number; settleDays: number; renewalsOnline: number }) {
  const rows: { label: string; value: string; ok: boolean; target: string; ratio: number }[] = [
    { label: "Bills paid through agency channel", value: pct(k.paidPct), ok: k.paidPct >= 0.8, target: "80% in 12 months", ratio: k.paidPct / 0.8 },
    { label: "PSP settlement time after collection", value: `${settleDays.toFixed(1)} days`, ok: settleDays <= 2, target: "≤ 2 working days", ratio: Math.min(1, 2 / Math.max(settleDays, 0.1)) },
    { label: "Pilot-ward premises enumerated & verified", value: pct(pilotEnumeration), ok: pilotEnumeration >= 0.95, target: "95% in 6 months", ratio: pilotEnumeration / 0.95 },
    { label: "On-time pickup rate", value: pct(k.onTimePct), ok: k.onTimePct >= 0.85, target: "85% in 6 months", ratio: k.onTimePct / 0.85 },
    { label: "Complaints closed within SLA", value: pct(k.slaRate), ok: k.slaRate >= 0.9, target: "90%", ratio: k.slaRate / 0.9 },
    { label: "Dump-site tonnage variance vs pickups", value: pct(Math.abs(k.variance), 1), ok: Math.abs(k.variance) < 0.1, target: "< 10% per PSP / month", ratio: Math.min(1, 0.1 / Math.max(Math.abs(k.variance), 0.001)) },
    { label: "PSP licence renewals completed online", value: pct(renewalsOnline), ok: renewalsOnline >= 1, target: "100% new cycle", ratio: renewalsOnline },
    { label: "Enforcement cases with recorded outcome", value: pct(k.casesClosed ? k.casesWithOutcome / k.casesClosed : 1), ok: k.casesWithOutcome === k.casesClosed, target: "100%", ratio: k.casesClosed ? k.casesWithOutcome / k.casesClosed : 1 },
  ];
  return (
    <ul className="divide-y divide-line/70 px-5 pb-3">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] text-ink-2">{r.label}</span>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
              <span className={cx("block h-full rounded-full", r.ok ? "bg-good" : "bg-sun")} style={{ width: `${Math.min(100, r.ratio * 100)}%` }} />
            </span>
          </span>
          <span className="w-20 text-right">
            <span className="block text-[13px] font-bold tnum">{r.value}</span>
            <span className="block text-[10.5px] text-ink-3">{r.target}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AttentionList({ items }: { items: { tone: "critical" | "warning" | "info"; text: string; href: string }[] }) {
  return (
    <ul className="divide-y divide-line/70 px-5 pb-3">
      {items.map((i, k) => (
        <li key={k}>
          <Link href={i.href} className="flex items-center gap-3 py-2.5 text-[12.5px] text-ink-2 hover:text-ink">
            <span className={cx("size-2 shrink-0 rounded-full", i.tone === "critical" ? "bg-crit" : i.tone === "warning" ? "bg-sun" : "bg-info")} />
            <span className="flex-1">{i.text}</span>
            <ArrowRight className="size-3.5 text-ink-3" />
          </Link>
        </li>
      ))}
      {!items.length && (
        <li className="flex items-center gap-2 py-6 text-[12.5px] text-ink-3">
          <CircleAlert className="size-4" /> Nothing needs attention right now.
        </li>
      )}
    </ul>
  );
}

export function StatusBadge({ meta, value }: { meta: Record<string, { label: string; tone: "neutral" | "info" | "brand" | "good" | "warning" | "critical" }>; value: string }) {
  const m = meta[value];
  return <Badge tone={m?.tone ?? "neutral"} dot>{m?.label ?? value}</Badge>;
}
