import Image from "next/image";
import { cx } from "@/lib/format";

/** OGWAMA mark + wordmark. `tone="light"` for dark backgrounds. */
export function Brand({ compact, tone = "dark" }: { compact?: boolean; tone?: "dark" | "light" }) {
  return (
    <div className="flex items-center gap-2.5">
      <Image src="/brand/ogwama-mark.png" alt="OGWAMA" width={compact ? 30 : 36} height={compact ? 32 : 38} className="shrink-0" priority />
      <div className="leading-none">
        <div className={cx("text-[21px] font-black tracking-[-0.02em]", tone === "light" ? "text-white" : "text-ink")}>
          OGWAMA<span className={cx("ml-1.5 align-middle text-[10px] font-bold tracking-wide uppercase", tone === "light" ? "text-[#fcd60d]" : "text-sun")}>Insider</span>
        </div>
        {!compact && <div className={cx("mt-1 text-[10px] font-medium tracking-wide", tone === "light" ? "text-white/50" : "text-ink-3")}>Ogun State Waste Management Agency</div>}
      </div>
    </div>
  );
}
