"use client";

import { LogOut } from "lucide-react";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "@/lib/format";
import { useNow, usePartner, useStore } from "@/lib/store";
import type { AccountRole, OrgKind } from "@/lib/types";
import { Brand } from "../brand";
import { DevPanel } from "../dev-panel";
import { LiveDriver } from "../shell";
import { Avatar } from "../ui";

export const KIND_LABEL: Record<OrgKind, string> = { psp: "PSP portal", vendor: "Vendor portal", parent: "Estate / CDC portal", industry: "Industry portal", site: "Dump-site gate" };
export const ROLE_LABEL: Record<AccountRole, string> = { admin: "Company admin", member: "Staff user", driver: "Driver", gatekeeper: "Gatekeeper" };

export interface PortalTab {
  value: string;
  label: string;
  count?: number;
}

/** Partner-facing frame: dark brand header with the organisation, pill navigation, mobile-first body. */
export function PortalShell({ tabs, tab, onTab, children, sub }: { tabs: PortalTab[]; tab: string; onTab: (t: string) => void; children: ReactNode; sub?: ReactNode }) {
  const me = usePartner();
  const logout = useStore((s) => s.logout);
  const live = useStore((s) => s.live);
  const now = useNow();
  const router = useRouter();
  if (!me) return null;
  return (
    <div className="min-h-screen">
      <LiveDriver />
      <header className="side-gradient no-print text-white">
        <div className="mx-auto max-w-[1280px] px-4 pt-5 pb-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Brand tone="light" compact />
            <span className="hidden rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#ffd84d] sm:inline">{KIND_LABEL[me.acc.kind]}</span>
            <div className="flex-1" />
            <span className="hidden items-center gap-2 text-[12px] text-white/55 md:flex">
              {format(now, "EEE d MMM, HH:mm")}
              {live && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#d42f1f]/25 px-2 py-0.5 text-[10.5px] font-bold text-[#ffb4a8]">
                  <span className="live-dot size-1.5 rounded-full bg-[#ff6b57]" /> LIVE SIM
                </span>
              )}
            </span>
            <div className="flex items-center gap-2.5">
              <Avatar name={me.acc.name} className="size-8" />
              <div className="hidden leading-tight sm:block">
                <div className="text-[13px] font-semibold">{me.acc.name}</div>
                <div className="text-[11px] text-white/50">{ROLE_LABEL[me.acc.role]}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                router.push("/login");
              }}
              className="grid size-9 place-items-center rounded-full text-[#ff8a5c] hover:bg-white/10"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut className="size-[18px]" />
            </button>
          </div>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[26px] leading-tight font-bold tracking-[-0.02em] sm:text-[30px]">{me.org.name}</h1>
              {sub && <div className="mt-1 text-[13px] text-white/60">{sub}</div>}
            </div>
          </div>
          {tabs.length > 1 && (
            <nav className="-mx-1 mt-5 flex gap-1 overflow-x-auto pb-1">
              {tabs.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => onTab(t.value)}
                  className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors", tab === t.value ? "nav-active" : "text-white/70 hover:bg-white/10 hover:text-white")}
                >
                  {t.label}
                  {!!t.count && <span className={cx("rounded-full px-1.5 text-[11px] tnum", tab === t.value ? "bg-black/10" : "bg-white/15")}>{t.count}</span>}
                </button>
              ))}
            </nav>
          )}
        </div>
        <div className="logo-stripe h-[3px] opacity-90" />
      </header>
      <main className="rise mx-auto max-w-[1280px] px-4 pt-6 pb-24 sm:px-6 lg:px-8">{children}</main>
      <DevPanel />
    </div>
  );
}
