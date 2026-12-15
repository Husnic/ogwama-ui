"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";

const PUBLIC = (p: string) => p === "/login" || p.startsWith("/qr") || p.startsWith("/register");
const PORTAL = (p: string) => p.startsWith("/portal");

/** Rehydrates the IndexedDB world; generates it on first load. */
export function Providers({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("Preparing workspace…");
  const userId = useStore((s) => s.userId);
  const partnerId = useStore((s) => s.partnerId);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    (async () => {
      await useStore.persist.rehydrate();
      if (!useStore.getState().seededAt) {
        setMsg("Generating 5½ months of simulated operations…");
        await new Promise((r) => setTimeout(r, 30));
        useStore.getState().seed();
      } else {
        // bring the simulated clock up to real time (unless it was advanced into the future)
        useStore.getState().catchUp();
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (PORTAL(path) ? !partnerId : !userId && !PUBLIC(path)) router.replace("/login");
  }, [ready, userId, partnerId, path, router]);

  const blocked = PORTAL(path) ? !partnerId : !userId && !PUBLIC(path);
  if (!ready || blocked) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        <div className="flex flex-col items-center gap-4 text-ink-3">
          <Image src="/brand/ogwama-mark.png" alt="" width={52} height={55} className="animate-pulse" priority />
          <p className="text-sm">{msg}</p>
          <div className="logo-stripe h-1 w-24 rounded-full opacity-80" />
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
