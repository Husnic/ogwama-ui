"use client";

import { format } from "date-fns";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { monthsIn, periodOf, previous, type PeriodKind, type Range } from "./periods";
import { lgaScope } from "./rbac";
import type { Data, Scope } from "./selectors";
import { useMe, useNow, useStore } from "./store";

export function useData(): Data {
  const s = useStore();
  const { wards, lgas, psps, vehicles, allocations, requests, parents, premises, bills, payments, settlements, batches, recon, refunds, runs, disputes, complaints, sites, gateLogs, scavengers, cases, industries, vendors, manifests, centres, outreach, tariffs, splits, staff, settings, clock, accounts, notices } = s;
  return useMemo(
    () => ({ wards, lgas, psps, vehicles, allocations, requests, parents, premises, bills, payments, settlements, batches, recon, refunds, runs, disputes, complaints, sites, gateLogs, scavengers, cases, industries, vendors, manifests, centres, outreach, tariffs, splits, staff, settings, clock, accounts, notices }),
    [wards, lgas, psps, vehicles, allocations, requests, parents, premises, bills, payments, settlements, batches, recon, refunds, runs, disputes, complaints, sites, gateLogs, scavengers, cases, industries, vendors, manifests, centres, outreach, tariffs, splits, staff, settings, clock, accounts, notices],
  );
}

/** Wards the current user may see (ward-limited roles), as a Set; null = state-wide. */
export function useScope(): { scope: Scope; lgas: string[] | null } {
  const me = useMe();
  const wards = useStore((s) => s.wards);
  return useMemo(() => {
    const l = lgaScope(me);
    return { scope: l ? new Set(wards.filter((w) => l.includes(w.lgaId)).map((w) => w.id)) : null, lgas: l };
  }, [me, wards]);
}

export function usePeriod(initial: PeriodKind = "month") {
  const today = useNow();
  const [kind, setKind] = useState<PeriodKind>(initial);
  const [offset, setOffset] = useState(0);
  const dKind = useDeferredValue(kind);
  const dOffset = useDeferredValue(offset);
  const dayKey = format(today, "yyyy-MM-dd-HH");
  const p = useMemo(() => {
    let cur = periodOf(dKind, today);
    for (let i = 0; i < dOffset; i++) cur = previous(cur);
    return cur;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dKind, dOffset, dayKey]);
  const effective = useMemo(() => ({ ...p, to: p.to > today ? today : p.to }), [p, today]);
  const prev = useMemo(() => {
    const pp = previous(p);
    const span = effective.to.getTime() - effective.from.getTime();
    return { ...pp, to: new Date(Math.min(pp.to.getTime(), pp.from.getTime() + span)) };
  }, [p, effective]);
  return { kind, setKind: (k: PeriodKind) => (setKind(k), setOffset(0)), offset, setOffset, period: effective, full: p, prev, today };
}

/** Month buckets from the pilot start (Jul 2026) to today. */
export function useMonths(): { label: string; key: string; range: Range }[] {
  const today = useNow();
  const mk = format(today, "yyyy-MM-dd-HH");
  return useMemo(() => {
    const from = new Date(2026, 6, 1);
    return monthsIn({ from, to: today }).map((m) => {
      const p = periodOf("month", m);
      return { label: format(m, "MMM"), key: p.key, range: { from: p.from, to: p.to > today ? today : p.to } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mk]);
}

/** Read a query-string param after mount (avoids Suspense requirements of useSearchParams). */
export function useQueryParam(key: string): [string | null, (v: string | null) => void] {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    setV(new URLSearchParams(window.location.search).get(key));
  }, [key]);
  const set = (nv: string | null) => {
    setV(nv);
    const u = new URL(window.location.href);
    if (nv) u.searchParams.set(key, nv);
    else u.searchParams.delete(key);
    window.history.replaceState(null, "", u.toString());
  };
  return [v, set];
}
