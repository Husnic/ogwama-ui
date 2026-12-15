import { LGA_SHAPES, MAP_H, MAP_W, STATE_PATH, WARD_SHAPES, project } from "./ogun-wards";

export { LGA_SHAPES, MAP_H, MAP_W, STATE_PATH, WARD_SHAPES, project };
export type Pt = [number, number];
type Ring = Pt[];

const parse = (d: string): Ring[] => d.split("M").filter(Boolean).map((s) => s.replace(/Z/g, "").split("L").map((p) => p.split(",").map(Number) as Pt));
const bboxOf = (rings: Ring[]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1 - x0, y1 - y0];
};
const inRing = (p: Pt, r: Ring) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

export const WARD_GEO = Object.fromEntries(WARD_SHAPES.map((w) => { const rings = parse(w.d); return [w.id, { rings, bbox: bboxOf(rings) }]; }));
export const LGA_GEO = Object.fromEntries(LGA_SHAPES.map((l) => { const rings = parse(l.d); return [l.id, { rings, bbox: bboxOf(rings) }]; }));
export const WARD_BY_ID = Object.fromEntries(WARD_SHAPES.map((w) => [w.id, w]));

export const inWard = (p: Pt, wardId: string) => WARD_GEO[wardId].rings.some((r) => inRing(p, r));
export const unionBox = (boxes: number[][]): [number, number, number, number] => {
  const x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[0] + b[2])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  return [x0, y0, x1 - x0, y1 - y0];
};

/** Random point inside a ward polygon (rejection sampling), falling back to its centroid. */
export function pointInWard(wardId: string, rnd: () => number): Pt {
  const { bbox } = WARD_GEO[wardId];
  for (let i = 0; i < 40; i++) {
    const p: Pt = [bbox[0] + rnd() * bbox[2], bbox[1] + rnd() * bbox[3]];
    if (inWard(p, wardId)) return [+p[0].toFixed(1), +p[1].toFixed(1)];
  }
  return WARD_BY_ID[wardId].c;
}

/** Inverse of project(): map xy -> [lat, lon] (for GPS display). */
const [ax, bx] = (() => { const a = project(3, 7), b = project(4, 7); return [b[0] - a[0], a[0] - 3 * (b[0] - a[0])]; })();
const [ay, by] = (() => { const a = project(3, 7), b = project(3, 8); return [b[1] - a[1], a[1] - 7 * (b[1] - a[1])]; })();
export const unproject = (p: Pt): [number, number] => [+((p[1] - by) / ay).toFixed(5), +((p[0] - bx) / ax).toFixed(5)];
/** approx metres per map unit (for duplicate radius) */
export const M_PER_UNIT = (111_320 * Math.cos((7 * Math.PI) / 180)) / ax;
