"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SEQ, SEQ_RAG, SEQ_SUN, SEQ_WARM } from "@/lib/catalog";

const RAMPS = { green: SEQ, warm: SEQ_WARM, rag: SEQ_RAG, sun: SEQ_SUN } as const;
export type Ramp = keyof typeof RAMPS;
import { cx } from "@/lib/format";
import { LGA_GEO, LGA_SHAPES, MAP_H, MAP_W, STATE_PATH, WARD_BY_ID, WARD_GEO, WARD_SHAPES, unionBox } from "@/lib/geo";

/* Illustrated Ogun State board — paper land, LGA outlines, ward cells, printed place names, pins.
   Choropleth (values + ramp) or categorical (colors) fills. Click a ward to select; the board
   glides to that ward's LGA. Ward names appear once zoomed in. */

type VB = [number, number, number, number];
const FULL: VB = [0, 0, MAP_W, MAP_H];
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const LGA_NUDGE: Record<string, [number, number]> = { abs: [0, 0], ine: [6, -4], ijo: [0, 6], ren: [0, -4], ikn: [-4, 4] };
const LGA_SHORT: Record<string, string> = { abs: "Abk S.", ine: "Ijebu NE", ren: "Remo N.", ijo: "Ijebu-Ode", ikn: "Ikenne" };

export interface MapDot {
  id: string;
  xy: [number, number];
  color: string;
  r?: number;
  title?: string;
}
export interface MapPin {
  id: string;
  xy: [number, number];
  label: string;
  kind?: "site" | "centre";
}

export interface WardMapProps {
  values?: Record<string, number>;
  ramp?: Ramp;
  format?: (n: number) => string;
  metricLabel?: string;
  colors?: Record<string, string>;
  legend?: { label: string; color: string }[];
  selected?: string | null;
  onSelect?: (wardId: string | null) => void;
  focusLgas?: string[] | null;
  /** wards drawn hatched (e.g. not yet live, or allocation gaps) */
  hatch?: Set<string>;
  hatchLabel?: string;
  dots?: MapDot[];
  pins?: MapPin[];
  onPin?: (id: string) => void;
  height?: number | string;
  hoverInfo?: (wardId: string) => ReactNode;
  className?: string;
  compact?: boolean;
}

function fit(b: readonly number[], pad = 0.3, maxZoom = 6): VB {
  const [x, y, w, h] = b;
  const aspect = MAP_W / MAP_H;
  let bw = w * (1 + pad * 2);
  let bh = h * (1 + pad * 2);
  if (bw / bh > aspect) bh = bw / aspect;
  else bw = bh * aspect;
  const minW = MAP_W / maxZoom;
  if (bw < minW) {
    bw = minW;
    bh = minW / aspect;
  }
  return [x + w / 2 - bw / 2, y + h / 2 - bh / 2, bw, bh];
}

export function WardMap({ values, ramp = "rag", format, metricLabel, colors, legend, selected, onSelect, focusLgas, hatch, hatchLabel, dots, pins, onPin, height, hoverInfo, className, compact }: WardMapProps) {
  const selLga = selected ? WARD_BY_ID[selected]?.lga : null;
  const target = useMemo<VB>(() => {
    if (selLga) return fit(LGA_GEO[selLga].bbox, 0.35);
    if (focusLgas?.length) return fit(unionBox(focusLgas.map((l) => LGA_GEO[l].bbox)), 0.18);
    return FULL;
  }, [selLga, focusLgas]);
  const [manual, setManual] = useState(1);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [vb, setVb] = useState<VB>(target);
  const cur = useRef<VB>(vb);
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    setManual(1);
    setPan([0, 0]);
  }, [selLga, focusLgas]);

  useEffect(() => {
    const [tx, ty, tw, th] = target;
    const k = manual;
    const goal: VB = [tx + (tw - tw / k) / 2 + pan[0], ty + (th - th / k) / 2 + pan[1], tw / k, th / k];
    const from = cur.current;
    const t0 = performance.now();
    let raf = 0;
    const dur = drag.current ? 0 : 600;
    const tick = (now: number) => {
      const t = dur ? Math.min(1, (now - t0) / dur) : 1;
      const e = ease(t);
      const next = from.map((v, i) => v + (goal[i] - v) * e) as VB;
      cur.current = next;
      setVb(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, manual, pan]);

  const scale = MAP_W / vb[2];
  const ui = 1 / scale;

  const fillFor = useMemo(() => {
    const R = RAMPS[ramp];
    if (colors) return (id: string) => colors[id] ?? "var(--map-land)";
    if (!values) return () => "var(--map-land)";
    const vs = Object.values(values).filter((v) => Number.isFinite(v));
    const lo = Math.min(...vs), hi = Math.max(...vs);
    return (id: string) => {
      const v = values[id];
      if (v === undefined || !Number.isFinite(v)) return "var(--map-land)";
      const t = hi === lo ? 0.5 : (v - lo) / (hi - lo);
      return R[Math.min(R.length - 1, 1 + Math.round(t * (R.length - 2)))];
    };
  }, [values, colors, ramp]);

  const focusSet = useMemo(() => (focusLgas?.length ? new Set(focusLgas) : null), [focusLgas]);
  const hw = hover ? WARD_BY_ID[hover.id] : null;
  const lgaName = (id: string) => LGA_SHAPES.find((l) => l.id === id)?.name ?? id;
  const showWardNames = scale > 2.1;
  const R = RAMPS[ramp];
  const vals = values ? Object.values(values).filter((v) => Number.isFinite(v)) : [];

  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, px: pan[0], py: pan[1], moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current?.getBoundingClientRect();
    const dg = drag.current;
    if (dg && r && (e.buttons & 1)) {
      const dx = e.clientX - dg.x, dy = e.clientY - dg.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) dg.moved = true;
      if (dg.moved) {
        const k = vb[2] / r.width;
        setPan([dg.px - dx * k, dg.py - dy * k]);
        setHover(null);
      }
    }
  };
  const onUp = () => setTimeout(() => (drag.current = null), 0);

  return (
    <div
      ref={wrap}
      className={cx("relative touch-none overflow-hidden rounded-2xl bg-[var(--map-sea)]", className)}
      style={{ height: height ?? "auto", aspectRatio: height ? undefined : `${MAP_W} / ${MAP_H}` }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={() => {
        setHover(null);
        drag.current = null;
      }}
    >
      <svg viewBox={vb.join(" ")} className={cx("h-full w-full select-none", drag.current?.moved ? "cursor-grabbing" : "cursor-grab")} role="img" aria-label="Illustrated map of Ogun State wards" onClick={() => !drag.current?.moved && onSelect?.(null)}>
        <defs>
          <pattern id="wm-dots" width="9" height="9" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="0.7" fill="#c6bea4" opacity="0.35" />
          </pattern>
          <pattern id="wm-hatch-sea" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#cfc8b0" strokeWidth="1" opacity="0.5" />
          </pattern>
          <pattern id="wm-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="4" stroke="#8c8a7a" strokeWidth="0.9" opacity="0.45" />
          </pattern>
          <filter id="wm-land" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#3d4a3c" floodOpacity="0.16" />
          </filter>
          <filter id="wm-lift" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy={2 * ui} stdDeviation={3 * ui} floodColor="#14301b" floodOpacity="0.35" />
          </filter>
        </defs>

        <rect x={-600} y={-600} width={MAP_W + 1200} height={MAP_H + 1200} fill="url(#wm-hatch-sea)" opacity={0.55} />
        {!compact && (
          <g fontFamily="var(--font-satoshi)" fill="#b3b8ae" fontWeight={600} fontSize={13 * Math.max(ui, 0.5)} letterSpacing={3} pointerEvents="none">
            <text x={MAP_W * 0.36} y={MAP_H - 26}>LAGOS STATE</text>
            <text x={MAP_W * 0.5} y={26}>OYO STATE</text>
            <text x={MAP_W - 30} y={MAP_H * 0.3} textAnchor="middle" transform={`rotate(90 ${MAP_W - 30} ${MAP_H * 0.3})`}>ONDO STATE</text>
            <text x={10} y={MAP_H * 0.86} transform={`rotate(-90 10 ${MAP_H * 0.86})`}>REP. OF BENIN</text>
            <text x={MAP_W * 0.82} y={MAP_H - 16} fill="#9fb5c4">LAGOS LAGOON</text>
          </g>
        )}

        <path d={STATE_PATH} fill="var(--map-land)" filter="url(#wm-land)" />
        <path d={STATE_PATH} fill="url(#wm-dots)" pointerEvents="none" />

        {/* wards */}
        {WARD_SHAPES.map((w) => {
          const dim = focusSet && !focusSet.has(w.lga);
          const sel = selected === w.id;
          return (
            <path
              key={w.id}
              d={w.d}
              className={cx("ward-shape", onSelect && !dim && "cursor-pointer")}
              fill={fillFor(w.id)}
              opacity={dim ? 0.35 : selected && WARD_BY_ID[selected]?.lga !== w.lga ? 0.55 : 1}
              stroke="#ffffff"
              strokeWidth={(sel ? 1.6 : 0.6) * ui}
              strokeLinejoin="round"
              onClick={(e) => {
                e.stopPropagation();
                if (drag.current?.moved || dim) return;
                onSelect?.(selected === w.id ? null : w.id);
              }}
              onMouseMove={(e) => {
                if (drag.current?.moved) return;
                const r = wrap.current?.getBoundingClientRect();
                if (r) setHover({ id: w.id, x: e.clientX - r.left, y: e.clientY - r.top });
              }}
            />
          );
        })}
        {hatch && (
          <g pointerEvents="none">
            {WARD_SHAPES.filter((w) => hatch.has(w.id)).map((w) => (
              <path key={w.id} d={w.d} fill="url(#wm-hatch)" />
            ))}
          </g>
        )}

        {/* LGA outlines + state outline */}
        <g pointerEvents="none" fill="none" stroke="#5e5a49" strokeOpacity={0.45} strokeWidth={1.1 * ui} strokeLinejoin="round">
          {LGA_SHAPES.map((l) => (
            <path key={l.id} d={l.d} />
          ))}
        </g>
        <path d={STATE_PATH} fill="none" stroke="#4f4b3c" strokeOpacity={0.6} strokeWidth={1.6 * ui} pointerEvents="none" />

        {/* selected ward */}
        {selected && WARD_BY_ID[selected] && (
          <g pointerEvents="none">
            <path d={WARD_BY_ID[selected].d} fill="none" stroke="var(--ink)" strokeWidth={2.4 * ui} strokeLinejoin="round" filter="url(#wm-lift)" />
            <path d={WARD_BY_ID[selected].d} fill="none" stroke="#fcd60d" strokeWidth={1.2 * ui} strokeLinejoin="round" />
          </g>
        )}

        {/* dots (premises, complaints, incidents) */}
        {dots && (
          <g>
            {dots.map((d) => (
              <circle key={d.id} cx={d.xy[0]} cy={d.xy[1]} r={(d.r ?? 2.4) * Math.max(ui, 0.16)} fill={d.color} stroke="#fff" strokeWidth={0.6 * Math.max(ui, 0.16)} opacity={0.92}>
                {d.title && <title>{d.title}</title>}
              </circle>
            ))}
          </g>
        )}

        {/* pins */}
        {pins?.map((p) => {
          const s = 0.9 * ui;
          return (
            <g key={p.id} transform={`translate(${p.xy[0]} ${p.xy[1]})`} className={onPin ? "cursor-pointer" : undefined} onClick={(e) => { e.stopPropagation(); onPin?.(p.id); }}>
              <ellipse cx={0} cy={1 * s} rx={5.5 * s} ry={1.8 * s} fill="#2f2a1c" opacity={0.25} />
              <g transform={`scale(${s})`}>
                <path d="M0 0 C-2 -6 -9 -10 -9 -17 A9 9 0 1 1 9 -17 C9 -10 2 -6 0 0 Z" fill={p.kind === "centre" ? "#3b6fd8" : "#ef6a10"} stroke="#fff" strokeWidth={1.6} />
                {p.kind === "centre" ? (
                  <path d="M-4 -15 l4 -5 l4 5 M-3 -17 h6" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinecap="round" />
                ) : (
                  <path d="M-4.2 -20 h8.4 M-3.2 -20 l0.8 7 h4.8 l0.8 -7 M-1 -22 h2" stroke="#fff" strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </g>
              {scale > 1.4 && (
                <text y={8 * ui} textAnchor="middle" fontSize={9 * ui} fontWeight={700} fill="#7a3a06" stroke="#fff" strokeWidth={2.5 * ui} paintOrder="stroke" fontFamily="var(--font-satoshi)">
                  {p.label}
                </text>
              )}
            </g>
          );
        })}

        {/* labels */}
        <g pointerEvents="none" fontFamily="var(--font-satoshi)" fontWeight={700} textAnchor="middle" strokeLinejoin="round" paintOrder="stroke">
          {!showWardNames &&
            LGA_SHAPES.map((l) => {
              const [nx, ny] = LGA_NUDGE[l.id] ?? [0, 0];
              const dim = focusSet && !focusSet.has(l.id);
              const name = (scale < 1.4 && LGA_SHORT[l.id]) || l.name;
              return (
                <text key={l.id} x={l.label[0] + nx} y={l.label[1] + ny} fontSize={(compact ? 8.5 : 9.5) * ui} letterSpacing={0.8 * ui} fill={dim ? "#9aa29a" : "#2f3a31"} stroke="#f7f8f4" strokeOpacity={0.9} strokeWidth={3 * ui}>
                  {name.toUpperCase()}
                </text>
              );
            })}
          {showWardNames &&
            WARD_SHAPES.filter((w) => w.c[0] > vb[0] && w.c[0] < vb[0] + vb[2] && w.c[1] > vb[1] && w.c[1] < vb[1] + vb[3]).map((w) => (
              <text key={w.id} x={w.c[0]} y={w.c[1]} fontSize={(selected === w.id ? 10 : 8) * ui} fill={selected === w.id ? "#10150f" : "#2f3a31"} stroke="#f7f8f4" strokeOpacity={0.85} strokeWidth={2.6 * ui}>
                {w.name}
              </text>
            ))}
        </g>

        {/* compass */}
        {!compact && (
          <g transform={`translate(${vb[0] + vb[2] - 40 * ui} ${vb[1] + vb[3] - 46 * ui}) scale(${ui})`} pointerEvents="none" opacity={0.75}>
            <circle r={17} fill="#fbf7ea" stroke="#bdb293" strokeWidth={1} />
            <path d="M0 -13 L4 0 L0 13 L-4 0 Z" fill="#bdb293" />
            <path d="M0 -13 L4 0 L-4 0 Z" fill="var(--sun)" />
            <text y={-20} textAnchor="middle" fontSize={9} fontWeight={700} fill="#7d7258" fontFamily="var(--font-satoshi)">N</text>
          </g>
        )}
      </svg>

      {/* hover card */}
      {hw && hover && !(focusSet && !focusSet.has(hw.lga)) && (
        <div className="pointer-events-none absolute z-10 min-w-44 rounded-xl border border-line bg-surface/95 px-3 py-2 shadow-lg backdrop-blur" style={{ left: Math.min(hover.x + 14, (wrap.current?.clientWidth ?? 600) - 220), top: Math.max(8, hover.y - 64) }}>
          <div className="text-[12.5px] font-bold text-ink">{hw.name}</div>
          <div className="text-[11px] text-ink-3">
            Ward {String(hw.no).padStart(2, "0")} · {lgaName(hw.lga)} LGA
          </div>
          {values && format && <div className="mt-1 text-[12px] text-ink-2">{metricLabel}: <span className="font-bold text-ink tnum">{values[hw.id] !== undefined && Number.isFinite(values[hw.id]) ? format(values[hw.id]) : "—"}</span></div>}
          {hoverInfo?.(hw.id)}
        </div>
      )}

      {/* controls */}
      <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-xl border border-line bg-surface/90 shadow-sm backdrop-blur" onPointerDown={(e) => e.stopPropagation()}>
        <button className="p-1.5 text-ink-2 hover:bg-surface-2" onClick={() => setManual((m) => Math.min(8, m * 1.4))} aria-label="Zoom in">
          <Plus className="size-4" />
        </button>
        <button className="border-t border-line p-1.5 text-ink-2 hover:bg-surface-2" onClick={() => setManual((m) => Math.max(0.8, m / 1.4))} aria-label="Zoom out">
          <Minus className="size-4" />
        </button>
        <button
          className="border-t border-line p-1.5 text-ink-2 hover:bg-surface-2"
          onClick={() => {
            setManual(1);
            setPan([0, 0]);
            onSelect?.(null);
          }}
          aria-label="Reset view"
        >
          <RotateCcw className="size-3.5" />
        </button>
      </div>

      {/* legend */}
      {(legend || (values && format) || hatch) && !compact && (
        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[70%] rounded-xl border border-line bg-surface/90 px-3 py-2 shadow-sm backdrop-blur">
          {values && format && vals.length > 0 && !colors && (
            <>
              <div className="mb-1 text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">{metricLabel}</div>
              <div className="flex items-center gap-2 text-[10.5px] text-ink-3 tnum">
                <span>{format(Math.min(...vals))}</span>
                <div className="flex">
                  {R.slice(1).map((c) => (
                    <span key={c} className="h-2 w-3.5 first:rounded-l last:rounded-r" style={{ background: c }} />
                  ))}
                </div>
                <span>{format(Math.max(...vals))}</span>
              </div>
            </>
          )}
          {legend && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
              {legend.map((l) => (
                <span key={l.label} className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px]" style={{ background: l.color }} />
                  {l.label}
                </span>
              ))}
            </div>
          )}
          {hatch && hatch.size > 0 && (
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-2">
              <svg width="14" height="10">
                <rect width="14" height="10" rx="2" fill="#eceee6" />
                <rect width="14" height="10" rx="2" fill="url(#wm-hatch)" />
              </svg>
              {hatchLabel ?? "Hatched"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export { WARD_GEO };
