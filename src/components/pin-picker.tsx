"use client";

import { Crosshair, LocateFixed, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cx } from "@/lib/format";
import { M_PER_UNIT, STATE_PATH, WARD_BY_ID, WARD_GEO, WARD_SHAPES, inWard, pointInWard, unproject, type Pt } from "@/lib/geo";

/* Field-app style location picker. Opens framed on the chosen ward; scroll / buttons zoom down to
   street level (~100 m across), drag pans, click drops the pin. Existing premises in the ward are
   drawn so the officer can see neighbours, and any inside the duplicate radius light up. */

type VB = [number, number, number, number];
export interface PickerDot {
  id: string;
  xy: Pt;
  label: string;
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const MIN_W = 0.35; // ≈ 100 m across

function frame(wardId: string): VB {
  const [x, y, w, h] = WARD_GEO[wardId].bbox;
  const s = Math.max(w, h * 2.1) * 1.3;
  return [x + w / 2 - s / 2, y + h / 2 - s / 4.2, s, s / 2.1];
}

export function PinPicker({ wardId, value, onChange, allowed, dots, radiusM, height = 340 }: { wardId: string; value: Pt | null; onChange: (xy: Pt, wardId: string) => void; allowed?: Set<string> | null; dots: PickerDot[]; radiusM: number; height?: number }) {
  const [vb, setVb] = useState<VB>(() => frame(wardId));
  const [err, setErr] = useState<string | null>(null);
  const [fix, setFix] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vb: VB; moved: boolean } | null>(null);

  // Re-frame when the ward is changed from the form (not when the pin itself moved the ward).
  const lastWard = useRef(wardId);
  useEffect(() => {
    if (lastWard.current !== wardId && !(value && inWard(value, wardId))) setVb(frame(wardId));
    lastWard.current = wardId;
  }, [wardId, value]);

  const ui = vb[2] / 700; // ≈ one screen px in map units (picker is ~700px wide in the dialog)
  const streets = vb[2] < 4; // plots + buildings
  const roads = vb[2] < 24; // main roads
  const angle = hash(wardId) % 50;
  const rUnits = radiusM / M_PER_UNIT;

  const near = useMemo(() => (value ? dots.filter((d) => Math.hypot(d.xy[0] - value[0], d.xy[1] - value[1]) <= rUnits) : []), [dots, value, rUnits]);
  const nearest = useMemo(() => {
    if (!value || !dots.length) return null;
    let best = Infinity;
    for (const d of dots) best = Math.min(best, Math.hypot(d.xy[0] - value[0], d.xy[1] - value[1]));
    return best * M_PER_UNIT;
  }, [dots, value]);

  const toMap = (cx: number, cy: number): Pt | null => {
    const el = svg.current;
    if (!el) return null;
    const pt = el.createSVGPoint();
    pt.x = cx;
    pt.y = cy;
    const m = el.getScreenCTM();
    if (!m) return null;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y];
  };

  const zoomAt = (k: number, at?: Pt) => {
    setVb(([x, y, w, h]) => {
      const nw = Math.min(Math.max(w * k, MIN_W), 220);
      const f = nw / w;
      const [ax, ay] = at ?? [x + w / 2, y + h / 2];
      return [ax - (ax - x) * f, ay - (ay - y) * f, nw, h * f];
    });
  };

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = toMap(e.clientX, e.clientY) ?? undefined;
      zoomAt(Math.exp(e.deltaY * 0.0022), at);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const place = (p: Pt) => {
    const w = inWard(p, wardId) ? wardId : WARD_SHAPES.find((s) => inWard(p, s.id))?.id;
    if (!w) return setErr("That point is outside Ogun State.");
    if (allowed && !allowed.has(w)) return setErr(`${WARD_BY_ID[w].name} is outside your assigned wards.`);
    setErr(null);
    setFix(null);
    onChange([+p[0].toFixed(4), +p[1].toFixed(4)], w);
  };

  const gps = () => {
    // Simulated device fix: a point inside the ward with a reported accuracy; then zoom in on it.
    const p = value ?? pointInWard(wardId, Math.random);
    const acc = 4 + Math.round(Math.random() * 9);
    const j = (acc / M_PER_UNIT) * 0.6;
    const q: Pt = [p[0] + (Math.random() - 0.5) * j, p[1] + (Math.random() - 0.5) * j];
    place(inWard(q, wardId) ? q : p);
    setFix(acc);
    setVb([q[0] - 0.45, q[1] - 0.215, 0.9, 0.43]);
  };

  const ward = WARD_BY_ID[wardId];
  const gpsTxt = value ? unproject(value) : null;

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border border-line bg-[var(--map-sea)]" style={{ height }}>
        <svg
          ref={svg}
          viewBox={vb.join(" ")}
          preserveAspectRatio="xMidYMid slice"
          className={cx("h-full w-full touch-none select-none", drag.current?.moved ? "cursor-grabbing" : "cursor-crosshair")}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, vb, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !(e.buttons & 1)) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
            if (!d.moved) return;
            const r = svg.current!.getBoundingClientRect();
            const k = Math.max(d.vb[2] / r.width, d.vb[3] / r.height);
            setVb([d.vb[0] - dx * k, d.vb[1] - dy * k, d.vb[2], d.vb[3]]);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (d && !d.moved) {
              const p = toMap(e.clientX, e.clientY);
              if (p) place(p);
            }
          }}
          role="application"
          aria-label={`Map of ${ward.name}: click to drop the premises pin`}
        >
          <defs>
            {/* illustrative street blocks: ~45 m plots with building footprints, a main road every ~225 m */}
            <pattern id="pp-minor" width="0.16" height="0.16" patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
              <rect width="0.16" height="0.16" fill="#f4e7cc" />
              <g fill="#e6cfa6" stroke="#cfb084" strokeWidth={0.0025}>
                <rect x="0.022" y="0.024" width="0.05" height="0.042" rx="0.004" />
                <rect x="0.086" y="0.026" width="0.054" height="0.036" rx="0.004" />
                <rect x="0.026" y="0.088" width="0.042" height="0.054" rx="0.004" />
                <rect x="0.088" y="0.094" width="0.05" height="0.046" rx="0.004" />
              </g>
              <path d="M0 0H0.16M0 0V0.16" stroke="#fff" strokeWidth={0.02} fill="none" />
            </pattern>
            <pattern id="pp-major" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
              <path d="M0 0H0.8M0 0V0.8" stroke="#fff" strokeWidth={Math.max(0.05, ui * 4)} fill="none" />
              <path d="M0 0H0.8M0 0V0.8" stroke="#f2c40f" strokeWidth={Math.max(0.03, ui * 2.2)} fill="none" opacity={0.6} />
            </pattern>
            <clipPath id="pp-ward">
              <path d={ward.d} />
            </clipPath>
          </defs>
          <rect x={-500} y={-500} width={1800} height={1800} fill="var(--map-sea)" />
          <path d={STATE_PATH} fill="var(--map-land)" />
          {WARD_SHAPES.map((w) => {
            if (w.id === wardId) return null;
            const ok = !allowed || allowed.has(w.id);
            return <path key={w.id} d={w.d} fill={ok ? "#f3ede3" : "#e9e4db"} stroke="#d6cdbd" strokeWidth={ui * 1} />;
          })}
          <path d={ward.d} fill="#fdf3d8" />
          {roads && (
            <g clipPath="url(#pp-ward)" pointerEvents="none">
              {streets && <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill="url(#pp-minor)" />}
              <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill="url(#pp-major)" />
            </g>
          )}
          <path d={ward.d} fill="none" stroke="var(--brand-ink)" strokeWidth={ui * 2.2} strokeDasharray={`${ui * 7} ${ui * 4}`} />
          {!streets &&
            WARD_SHAPES.filter((w) => vb[2] < 260 && Math.abs(w.c[0] - (vb[0] + vb[2] / 2)) < vb[2] && Math.abs(w.c[1] - (vb[1] + vb[3] / 2)) < vb[3]).map((w) => (
              <text key={w.id} x={w.c[0]} y={w.c[1]} textAnchor="middle" fontSize={ui * (w.id === wardId ? 13 : 10.5)} fontWeight={w.id === wardId ? 700 : 600} fill={w.id === wardId ? "var(--brand-ink)" : "#a89e8e"} pointerEvents="none" style={{ paintOrder: "stroke" }} stroke="#fffaf0" strokeWidth={ui * 3}>
                {w.name}
              </text>
            ))}

          {/* existing premises */}
          {dots.map((d) => {
            const hit = near.some((n) => n.id === d.id);
            return (
              <g key={d.id}>
                {hit && <circle cx={d.xy[0]} cy={d.xy[1]} r={ui * 9} fill="var(--crit)" opacity={0.18} />}
                <circle cx={d.xy[0]} cy={d.xy[1]} r={ui * (streets ? 4.2 : 2.4)} fill={hit ? "var(--crit)" : "#7d7266"} stroke="#fff" strokeWidth={ui * 1.2}>
                  <title>{d.label}</title>
                </circle>
              </g>
            );
          })}

          {value && (
            <g pointerEvents="none">
              <circle cx={value[0]} cy={value[1]} r={rUnits} fill="var(--brand)" opacity={0.22} stroke="var(--brand-ink)" strokeWidth={ui} strokeDasharray={`${ui * 3} ${ui * 3}`} />
              {fix && <circle cx={value[0]} cy={value[1]} r={fix / M_PER_UNIT} fill="none" stroke="#3b6fd8" strokeWidth={ui * 1.4} opacity={0.7} />}
              <g transform={`translate(${value[0]} ${value[1]}) scale(${ui})`}>
                <ellipse cx={0} cy={0} rx={6} ry={2.4} fill="#000" opacity={0.2} />
                <path d="M0 0 C-2 -8 -11 -13 -11 -22 A11 11 0 1 1 11 -22 C11 -13 2 -8 0 0Z" fill="var(--sun)" stroke="#fff" strokeWidth={2} />
                <circle cx={0} cy={-22} r={4.2} fill="#fff" />
              </g>
            </g>
          )}
        </svg>

        <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-full border border-line bg-surface/95 shadow-sm">
          <button type="button" className="grid size-8 place-items-center text-ink-2 hover:bg-surface-2" onClick={() => zoomAt(0.5, value ?? undefined)} aria-label="Zoom in"><Plus className="size-4" /></button>
          <button type="button" className="grid size-8 place-items-center border-t border-line text-ink-2 hover:bg-surface-2" onClick={() => zoomAt(2, value ?? undefined)} aria-label="Zoom out"><Minus className="size-4" /></button>
          <button type="button" className="grid size-8 place-items-center border-t border-line text-ink-2 hover:bg-surface-2" onClick={() => setVb(frame(wardId))} aria-label="Show whole ward"><RotateCcw className="size-3.5" /></button>
        </div>
        <button type="button" onClick={gps} className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[12px] font-semibold text-white shadow-md hover:bg-ink/85">
          <LocateFixed className="size-3.5" /> Use device GPS
        </button>
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-surface/95 px-2.5 py-1 text-[11px] font-medium text-ink-2 shadow-sm">
          {streets ? "Street level" : "Ward view"} · {vb[2] * M_PER_UNIT >= 1000 ? `${(vb[2] * M_PER_UNIT / 1000).toFixed(1)} km` : `${Math.round(vb[2] * M_PER_UNIT)} m`} across · scroll to zoom, drag to pan
        </div>
        {!value && (
          <div className="pointer-events-none absolute inset-x-0 bottom-12 mx-auto w-fit rounded-full bg-brand px-3 py-1 text-[12px] font-semibold text-on-brand shadow-lg">
            <Crosshair className="mr-1 mb-0.5 inline size-3.5" />Zoom in and tap the building to drop the pin
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2">
        {gpsTxt ? (
          <span className="font-mono text-ink">{gpsTxt[0].toFixed(5)}°N, {gpsTxt[1].toFixed(5)}°E</span>
        ) : (
          <span className="text-ink-3">No pin yet</span>
        )}
        {fix && <span>GPS accuracy ±{fix} m</span>}
        {value && nearest !== null && <span>Nearest existing premises: {nearest < 1000 ? `${Math.round(nearest)} m` : `${(nearest / 1000).toFixed(1)} km`}</span>}
        {near.length > 0 && <span className="font-semibold text-crit">{near.length} existing premises within {radiusM} m — check for a duplicate</span>}
        {err && <span className="font-semibold text-crit">{err}</span>}
        <span className="ml-auto text-ink-3">{dots.length} premises already in {ward.name}</span>
      </div>
    </div>
  );
}
