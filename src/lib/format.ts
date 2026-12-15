import { clsx, type ClassValue } from "clsx";
import { format, parseISO } from "date-fns";
import { twMerge } from "tailwind-merge";

/** Money is stored as integer kobo (NFR-14). These take naira or kobo explicitly. */
export const k2n = (kobo: number) => kobo / 100;
export const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
export const nairaK = (kobo: number) => naira(kobo / 100);
export const nairaExact = (kobo: number) => "₦" + (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const nairaCompact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return "₦" + (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (a >= 1e6) return "₦" + (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (a >= 1e3) return "₦" + (n / 1e3).toFixed(0) + "K";
  return "₦" + Math.round(n);
};
export const kCompact = (kobo: number) => nairaCompact(kobo / 100);
export const num = (n: number) => Math.round(n).toLocaleString("en-NG");
export const tonnes = (t: number) => (t >= 1000 ? `${(t / 1000).toFixed(1)}kt` : `${t.toFixed(t < 10 ? 1 : 0)}t`);
export const fdate = (s?: string, f = "d MMM yyyy") => (s ? format(parseISO(s), f) : "—");
export const fdt = (s?: string) => (s ? format(parseISO(s), "d MMM yyyy, HH:mm") : "—");
export const ftime = (s?: string) => (s ? format(parseISO(s), "HH:mm") : "—");
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;
export const delta = (cur: number, prev: number) => (prev === 0 ? (cur ? 1 : 0) : (cur - prev) / prev);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
export const ratio = (a: number, b: number) => (b ? a / b : 0);
export const cx = (...c: ClassValue[]) => twMerge(clsx(c));
export const plural = (n: number, w: string, p = w + "s") => `${num(n)} ${n === 1 ? w : p}`;
