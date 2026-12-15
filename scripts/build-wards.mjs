// Builds src/lib/geo/ogun-wards.ts — an illustrated ward layer for Ogun State.
// LGA boundaries: geoBoundaries NGA ADM2 (CC BY 4.0), pre-projected in scripts/ogun-lga-source.ts.
// Ward polygons are ILLUSTRATIVE: each LGA is split into its ward count with relaxed Voronoi cells.
// Replace with the official ward GIS layer (INT-05) when available.
import fs from "node:fs";
import { Delaunay } from "d3-delaunay";
import pc from "polygon-clipping";

const src = fs.readFileSync(new URL("./ogun-lga-source.ts", import.meta.url), "utf8");
const MAP_W = +src.match(/MAP_W = (\d+)/)[1];
const MAP_H = +src.match(/MAP_H = (\d+)/)[1];
const STATE_PATH = JSON.parse(src.match(/STATE_PATH = (".*?");/)[1]);
const LGAS = JSON.parse(src.match(/LGA_SHAPES = (\[.*\]) as const;/)[1]);
const ZONES = JSON.parse(src.match(/ZONE_SHAPES = (\[.*\]) as const;/)[1]);

const WARDS = {
  "Abeokuta South": ["Ake I", "Ake II", "Ake III", "Ijemo", "Ibara I", "Ibara II", "Imo", "Itoko", "Ijeja", "Idi-Aba", "Oke-Ijeun", "Igbore", "Kemta I", "Kemta II", "Sodeke"],
  "Abeokuta North": ["Ago-Oko", "Gbagura", "Ikereku", "Ikija", "Imala", "Iberekodo", "Imope", "Lafenwa", "Oke-Ago-Owu", "Olorunda", "Sabo", "Totoro", "Elega", "Isaga", "Ibara-Orile", "Ilugun"],
  Odeda: ["Alabata", "Alagbagba", "Balogun-Itesi", "Ilugun-Orile", "Obantoko", "Odeda", "Olodo", "Opeji", "Osiele", "Orile-Ilugun"],
  "Ado Odo/Ota": ["Ota I", "Ota II", "Ota III", "Ado-Odo I", "Ado-Odo II", "Agbara I", "Agbara II", "Alapoti", "Igbesa", "Ilogbo", "Ijoko", "Iju", "Ketu-Adie-Owe", "Sango", "Atan", "Ere"],
  Ifo: ["Ifo I", "Ifo II", "Ifo III", "Agbado", "Akute", "Ajuwon", "Coker", "Ibogun", "Isheri", "Oke-Aro", "Ososun"],
  Ewekoro: ["Itori", "Wasimi", "Owode-Egba", "Papalanto", "Abule-Oko", "Ewekoro", "Elere", "Mosan", "Asa", "Arigbajo"],
  "Obafemi Owode": ["Mowe", "Ofada", "Owode", "Obafemi", "Ajura", "Kobape", "Egbeda", "Oba", "Onidundu", "Alapako-Oni", "Ibafo", "Asipa"],
  Shagamu: ["Makun", "Sabo I", "Sabo II", "Isote", "Ijagba", "Ijoku", "Ode-Lemo", "Ogijo", "Ofin", "Ibido", "Latawa", "Isokun", "Simawa", "Agbowa", "Surulere"],
  Ikenne: ["Ikenne I", "Ikenne II", "Ilisan I", "Ilisan II", "Iperu I", "Iperu II", "Ogere I", "Ogere II", "Irolu", "Ijesa-Remo"],
  "Remo North": ["Isara I", "Isara II", "Ode-Remo I", "Ode-Remo II", "Ilara", "Akaka", "Ipara", "Orile-Oko", "Ogbere-Remo", "Igan"],
  "Ijebu Ode": ["Porogun", "Ijada", "Ojowo", "Itamapako", "Oke-Aje", "Isoku", "Odo-Esa", "Central", "Ita-Afa", "Imoru", "Molipa"],
  "Ijebu North East": ["Ilese I", "Ilese II", "Atan-Ijebu", "Imuku", "Odosenlu", "Itamapo", "Ifesowapo", "Isonyin", "Ijade", "Erunwon"],
  "Ijebu North": ["Ago-Iwoye I", "Ago-Iwoye II", "Ijebu-Igbo I", "Ijebu-Igbo II", "Oru", "Awa", "Ilaporu", "Mamu", "Japara", "Oke-Agbo", "Ako-Onigbagbo"],
  "Ijebu East": ["Ogbere", "Imusin", "Itele", "Ijebu-Ife", "Owu-Ikija", "Mojoda", "Ajebandele", "Ikija", "Imobi", "Odogbade", "Ajegunle"],
  Odogbolu: ["Odogbolu I", "Odogbolu II", "Ososa", "Ijesa-Ijebu", "Ibefun", "Okun-Owa", "Aiyepe", "Ilado", "Ala", "Idowa", "Imodi", "Omu"],
  "Ogun Waterside": ["Abigi", "Iwopin", "Oni", "Efire", "Ibiade", "Lukogbe", "Ayila", "Ode-Omi", "Ilusin", "Makun-Omi"],
  "Yewa North": ["Ayetoro I", "Ayetoro II", "Igbogila", "Joga-Orile", "Imasayi", "Eggua", "Ijoun", "Sawonjo", "Owode-Ketu", "Ohunbe", "Igan-Okoto"],
  "Yewa South": ["Ilaro I", "Ilaro II", "Ilaro III", "Owode-Yewa I", "Owode-Yewa II", "Idogo", "Oke-Odan", "Ilobi", "Iwoye", "Ajilete"],
  "Imeko Afon": ["Imeko", "Afon", "Idofa", "Ilara-Imeko", "Iwoye-Ketu", "Moriwi", "Idi-Ayin", "Matapa", "Agborogi", "Kajola"],
  Ipokia: ["Ipokia I", "Ipokia II", "Idiroko", "Ihunbo", "Ijofin", "Tube", "Agosasa", "Maun", "Ifonyintedo", "Alari"],
};
const LGA_ID = {
  "Abeokuta South": "abs", "Abeokuta North": "abn", Odeda: "ode", "Ado Odo/Ota": "ota", Ifo: "ifo", Ewekoro: "ewe", "Obafemi Owode": "obo", Shagamu: "sag",
  Ikenne: "ikn", "Remo North": "ren", "Ijebu Ode": "ijo", "Ijebu North East": "ine", "Ijebu North": "ijn", "Ijebu East": "ije", Odogbolu: "odo",
  "Ogun Waterside": "ogw", "Yewa North": "yen", "Yewa South": "yes", "Imeko Afon": "ima", Ipokia: "ipo",
};
const LGA_NAME = { "Ado Odo/Ota": "Ado-Odo/Ota", Shagamu: "Sagamu", "Ijebu Ode": "Ijebu-Ode", "Obafemi Owode": "Obafemi-Owode", "Imeko Afon": "Imeko-Afon" };

// path "M..L..Z" -> rings
const rings = (d) => d.split("M").filter(Boolean).map((s) => s.replace(/Z/g, "").split("L").map((p) => p.split(",").map(Number)));
const close = (r) => (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]]);
const toPath = (mp) => mp.map((poly) => poly.map((r) => "M" + r.slice(0, -1).map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L") + "Z").join("")).join("");
const ringArea = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
const ringCentroid = (r) => { let a = 0, x = 0, y = 0; for (let i = 0; i < r.length - 1; i++) { const k = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += k; x += (r[i][0] + r[i + 1][0]) * k; y += (r[i][1] + r[i + 1][1]) * k; } a /= 2; return [x / (6 * a), y / (6 * a)]; };
const biggest = (mp) => mp.map((poly) => poly[0]).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))[0];
const inside = (pt, mp) => mp.some((poly) => { let c = false; const r = poly[0]; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; });

let seed = 20261214;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const lgaOut = [];
const wardOut = [];
for (const l of LGAS) {
  const names = WARDS[l.name];
  if (!names) throw new Error("no wards for " + l.name);
  const geom = rings(l.d).map((r) => [close(r)]);
  const all = geom.flatMap((p) => p[0]);
  const [x0, y0, x1, y1] = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))];
  let pts = [];
  while (pts.length < names.length) {
    const p = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
    if (inside(p, geom)) pts.push(p);
  }
  let cells;
  for (let it = 0; it < 14; it++) {
    const v = Delaunay.from(pts).voronoi([x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
    cells = pts.map((_, i) => pc.intersection([v.cellPolygon(i)], geom));
    pts = cells.map((c, i) => (c.length ? ringCentroid(biggest(c)) : pts[i]));
  }
  const id = LGA_ID[l.name];
  const lc = ringCentroid(biggest(geom));
  lgaOut.push({ id, name: LGA_NAME[l.name] ?? l.name, d: l.d, label: lc.map((n) => +n.toFixed(1)) });
  // sort wards top-left -> bottom-right so codes read naturally
  const order = cells.map((c, i) => ({ c, p: pts[i] })).sort((a, b) => a.p[1] - b.p[1] || a.p[0] - b.p[0]);
  order.forEach(({ c, p }, i) => {
    const area = c.reduce((a, poly) => a + Math.abs(ringArea(poly[0])), 0);
    wardOut.push({ id: `${id}-${String(i + 1).padStart(2, "0")}`, lga: id, no: i + 1, name: names[i], d: toPath(c), c: p.map((n) => +n.toFixed(1)), area: Math.round(area) });
  });
}

// lon/lat -> map xy, least-squares from the zone office anchors used by the source build
const ANCHORS = { abs: [3.352, 7.155], ifo: [3.2, 6.82], atn: [3.06, 6.68], mow: [3.43, 6.81], sag: [3.65, 6.84], ikn: [3.71, 6.87], ijo: [3.92, 6.82], ago: [3.91, 6.94], odo: [3.77, 6.83], ije: [4.2, 6.8], yen: [3.03, 7.23], ila: [3.02, 6.89], abn: [3.27, 7.25] };
const fit = (xs, ys) => { const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; }); const a = sxy / sxx; return [a, my - a * mx]; };
const A = ZONES.filter((z) => ANCHORS[z.id]);
const fx = fit(A.map((z) => ANCHORS[z.id][0]), A.map((z) => z.officeXY[0]));
const fy = fit(A.map((z) => ANCHORS[z.id][1]), A.map((z) => z.officeXY[1]));

const out = `// GENERATED by scripts/build-wards.mjs — do not edit.
// LGA boundaries: geoBoundaries (wmgeolab) NGA ADM2, CC BY 4.0.
// Ward polygons are ILLUSTRATIVE (relaxed Voronoi split of each LGA). Swap for the official ward GIS layer.
export const MAP_W = ${MAP_W};
export const MAP_H = ${MAP_H};
export const STATE_PATH = ${JSON.stringify(STATE_PATH)};
export const LGA_SHAPES: { id: string; name: string; d: string; label: [number, number] }[] = ${JSON.stringify(lgaOut)};
export const WARD_SHAPES: { id: string; lga: string; no: number; name: string; d: string; c: [number, number]; area: number }[] = ${JSON.stringify(wardOut)};
/** Project longitude/latitude to map coordinates (linear fit, good to a few px at state scale). */
export const project = (lon: number, lat: number): [number, number] => [${fx[0].toFixed(4)} * lon + ${fx[1].toFixed(3)}, ${fy[0].toFixed(4)} * lat + ${fy[1].toFixed(3)}];
`;
fs.writeFileSync(new URL("../src/lib/geo/ogun-wards.ts", import.meta.url), out);
console.log("ok", lgaOut.length, "LGAs", wardOut.length, "wards", (out.length / 1024).toFixed(0) + "KB", "fx", fx, "fy", fy);
