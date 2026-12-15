"use client";

import {
  BarChart3, Bell, Building2, Factory, FileText, Gavel, Home, LayoutGrid, LogOut, Map, MessageSquareWarning, PanelLeft, ScrollText, Settings, Trash2, Truck, Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { ROLE_META } from "@/lib/catalog";
import { cx, fdt } from "@/lib/format";
import { can, type Action } from "@/lib/rbac";
import { roleNotified, useMe, useNow, useStore } from "@/lib/store";
import { Brand } from "./brand";
import { DevPanel } from "./dev-panel";
import { Avatar } from "./ui";

type NavItem = { href: string; label: string; icon: typeof Map; need?: Action };
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Oversight",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutGrid },
      { href: "/map", label: "Service map", icon: Map, need: "map.view" },
      { href: "/performance", label: "PSP performance", icon: BarChart3, need: "performance.view" },
    ],
  },
  {
    group: "Operations",
    items: [
      { href: "/psps", label: "PSPs & fleet", icon: Truck, need: "psp.view" },
      { href: "/premises", label: "Premises register", icon: Home, need: "premises.view" },
      { href: "/pickups", label: "Pickups", icon: Building2, need: "pickups.view" },
      { href: "/complaints", label: "Complaints", icon: MessageSquareWarning, need: "complaints.view" },
      { href: "/dumpsites", label: "Dump sites", icon: Trash2, need: "dumpsites.view" },
    ],
  },
  { group: "Revenue", items: [{ href: "/finance", label: "Collections & settlement", icon: Wallet, need: "finance.view" }] },
  {
    group: "Compliance",
    items: [
      { href: "/enforcement", label: "Enforcement", icon: Gavel, need: "enforcement.view" },
      { href: "/industry", label: "Industry & recycling", icon: Factory, need: "industry.view" },
    ],
  },
  { group: "Reporting", items: [{ href: "/reports", label: "Reports", icon: FileText, need: "reports.view" }] },
  {
    group: "Administration",
    items: [
      { href: "/settings", label: "Configuration", icon: Settings, need: "config.view" },
      { href: "/audit", label: "Audit log", icon: ScrollText, need: "audit.view" },
    ],
  },
];
const ALL_ITEMS = NAV.flatMap((g) => g.items);

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  const path = usePathname();
  const router = useRouter();
  const logout = useStore((s) => s.logout);
  const lgas = useStore((s) => s.lgas);
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.need || can(me, i.need)) })).filter((g) => g.items.length);
  const scope = me?.lgaIds.length ? me.lgaIds.map((l) => lgas.find((x) => x.id === l)?.name).join(" · ") : "State-wide";

  return (
    <aside className="side-gradient flex h-full w-[256px] flex-col rounded-[22px] text-white shadow-[0_10px_30px_-12px_rgba(8,13,9,0.6)]">
      <div className="px-6 pt-7 pb-4">
        <Brand tone="light" />
      </div>
      <div className="mx-4 mb-1 overflow-hidden rounded-2xl bg-white/[0.06] text-[12px]">
        <div className="logo-stripe h-[3px] opacity-80" />
        <div className="px-3.5 py-2.5">
          <div className="font-semibold text-white/90">{me && ROLE_META[me.role].dept} department</div>
          <div className="truncate text-white/45">{scope}</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-4 pb-4">
        {nav.map((g) => (
          <div key={g.group} className="mt-4">
            <div className="px-3 pb-1.5 text-[11px] font-medium text-white/35">{g.group}</div>
            <div className="space-y-0.5">
              {g.items.map((i) => {
                const active = path === i.href || path.startsWith(i.href + "/");
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    onClick={onNavigate}
                    className={cx(
                      "flex items-center gap-3 rounded-full px-3.5 py-2 text-[14px] font-medium transition-colors",
                      active ? "nav-active" : "text-white/70 hover:bg-white/[0.07] hover:text-white",
                    )}
                  >
                    <i.icon className="size-[18px]" strokeWidth={1.9} />
                    {i.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-4 pb-6">
        <button
          type="button"
          onClick={() => {
            logout();
            router.push("/login");
          }}
          className="flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-[14px] font-medium text-[#ff8a5c] transition-colors hover:bg-white/[0.06]"
        >
          <LogOut className="size-[18px]" strokeWidth={1.9} /> Log out
        </button>
      </div>
    </aside>
  );
}

/** Drives the live simulator while enabled. */
export function LiveDriver() {
  const live = useStore((s) => s.live);
  const tick = useStore((s) => s.tick);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => tick(), 2600);
    return () => clearInterval(t);
  }, [live, tick]);
  return null;
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen">
      <LiveDriver />
      <div className="no-print fixed inset-y-0 left-0 z-30 hidden p-3 lg:block">
        <Sidebar />
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-40 bg-ink/30 p-3 backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="h-full w-fit">
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
      <div className="print-shell lg:pl-[280px]">
        <Topbar onMenu={() => setOpen(true)} />
        <main className="mx-auto max-w-[1440px] px-4 pt-6 pb-16 sm:px-6 lg:px-8">{children}</main>
      </div>
      <DevPanel />
    </div>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const me = useMe();
  const path = usePathname();
  const now = useNow();
  const live = useStore((s) => s.live);
  const ahead = now.getTime() > Date.now() + 60_000;
  const current = ALL_ITEMS.find((i) => path === i.href || path.startsWith(i.href + "/"));
  if (!me) return null;
  return (
    <header className="no-print sticky top-0 z-20 flex h-[68px] items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button type="button" className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 lg:hidden" onClick={onMenu} aria-label="Open menu">
        <PanelLeft className="size-[18px]" />
      </button>
      <PanelLeft className="hidden size-[18px] text-ink-3 lg:block" />
      <span className="text-[14px] font-medium text-ink-2">{current?.label ?? "OGWAMA"}</span>
      <span className="hidden items-center gap-2 text-[13px] text-ink-3 md:flex">
        · {format(now, "EEE d MMM yyyy, HH:mm")}
        {live && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-crit-soft px-2 py-0.5 text-[11px] font-bold text-crit">
            <span className="live-dot size-1.5 rounded-full bg-crit" /> LIVE SIM
          </span>
        )}
        {!live && ahead && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[11px] font-semibold text-gold-ink">simulated ahead</span>}
      </span>
      <div className="flex-1" />
      <Notifications />
      <div className="flex items-center gap-3 pl-1">
        <Avatar name={me.name} />
        <div className="hidden leading-tight sm:block">
          <div className="text-[14px] font-bold">{me.name}</div>
          <div className="text-[12px] text-ink-3">{ROLE_META[me.role].label}</div>
        </div>
      </div>
    </header>
  );
}

function Notifications() {
  const me = useMe();
  const all = useStore((s) => s.notifications);
  const markRead = useStore((s) => s.markRead);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const mine = useMemo(() => all.filter((n) => roleNotified(n, me?.role)).slice(0, 30), [all, me]);
  const unread = mine.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((b) => !b)} className="relative grid size-10 place-items-center rounded-full text-ink-2 ring-1 ring-line ring-inset hover:bg-surface-2" aria-label="Notifications">
        <Bell className="size-[18px]" strokeWidth={1.9} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-[18px] place-items-center rounded-full bg-sun px-1 text-[10px] font-bold text-white ring-2 ring-surface">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="rise absolute right-0 mt-2 w-[360px] overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-[14px] font-bold">Notifications</span>
            {unread > 0 && (
              <button type="button" className="text-[12.5px] font-semibold text-brand-ink" onClick={() => markRead(mine.map((n) => n.id))}>
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto border-t border-line">
            {mine.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-ink-3">You’re all caught up.</p>}
            {mine.map((n) => (
              <button
                type="button"
                key={n.id}
                onClick={() => {
                  markRead([n.id]);
                  setOpen(false);
                  if (n.href) router.push(n.href);
                }}
                className={cx("flex w-full gap-3 border-b border-line px-4 py-3 text-left text-[13px] hover:bg-surface-2", !n.read && "bg-brand-tint")}
              >
                <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.tone === "critical" ? "bg-crit" : n.tone === "warning" ? "bg-sun" : n.tone === "good" ? "bg-good" : "bg-info", n.read && "opacity-30")} />
                <span>
                  <span className="block text-ink">{n.text}</span>
                  <span className="mt-0.5 block text-[11.5px] text-ink-3">{fdt(n.at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
