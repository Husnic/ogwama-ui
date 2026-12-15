/* Simulation engine.
   One engine produces history (seed) and the live simulator: `advance(world, from, to)` steps time forward,
   issuing bills, taking payments, running pickups, gate entries, complaints, cases, settlements and remittances.
   Seed = static world setup + advance(1 Jul → now). "Advance a day" and the live feed call the same function. */

import { addDays, addHours, differenceInCalendarMonths, format, formatISO, isWeekend, startOfDay, startOfMonth } from "date-fns";
import { CATEGORY_META, COMPLAINT_META, LATE_REASONS, OFFENCES, OPENING_SPLIT, OPENING_TARIFF, PSP_CHECKLIST, PSP_DOCS } from "./catalog";
import { feeLines, split } from "./fees";
import { LGA_SHAPES, M_PER_UNIT, WARD_SHAPES, pointInWard, project, unproject } from "./geo";
import type {
  AllocRequest, Allocation, AuditEntry, Bill, Category, Channel, Complaint, ComplaintChannel, ComplaintType, Dispute, DumpSite, EnfCase, FeedItem, FieldBatch, GateLog, Industry, Lga, Manifest,
  Notification, Outreach, Parent, Payment, PickupRun, Premises, Psp, ReconException, RecyclingCentre, Refund, Role, Scavenger, Settings, Settlement, SplitRule, Staff, Tariff, Vehicle, Vendor, Ward,
  Owner, Account, Notice,
} from "./types";

export interface World {
  clock: string;
  lgas: Lga[];
  wards: Ward[];
  staff: Staff[];
  psps: Psp[];
  vehicles: Vehicle[];
  allocations: Allocation[];
  requests: AllocRequest[];
  parents: Parent[];
  premises: Premises[];
  bills: Bill[];
  payments: Payment[];
  settlements: Settlement[];
  batches: FieldBatch[];
  recon: ReconException[];
  refunds: Refund[];
  runs: PickupRun[];
  disputes: Dispute[];
  complaints: Complaint[];
  sites: DumpSite[];
  gateLogs: GateLog[];
  scavengers: Scavenger[];
  cases: EnfCase[];
  industries: Industry[];
  vendors: Vendor[];
  manifests: Manifest[];
  centres: RecyclingCentre[];
  outreach: Outreach[];
  tariffs: Tariff[];
  splits: SplitRule[];
  settings: Settings;
  audit: AuditEntry[];
  notifications: Notification[];
  feed: FeedItem[];
  accounts: Account[];
  notices: Notice[];
  seq: number;
}
export const COLLECTIONS = ["lgas", "wards", "staff", "psps", "vehicles", "allocations", "requests", "parents", "premises", "bills", "payments", "settlements", "batches", "recon", "refunds", "runs", "disputes", "complaints", "sites", "gateLogs", "scavengers", "cases", "industries", "vendors", "manifests", "centres", "outreach", "tariffs", "splits", "audit", "notifications", "feed", "accounts", "notices"] as const;

/* ── RNG & helpers ─────────────────────────────────────────────────── */
export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** stable 0..1 per string (payer propensity etc. without storing it) */
/** Deterministic owner for a seeded premises (also used to backfill older saved worlds). */
export function ownerFor(p: Pick<Premises, "id" | "category" | "name" | "phone">): Owner {
  const h = (k: string) => h01(p.id + k);
  const at = <T,>(a: T[], k: string) => a[Math.floor(h(k) * a.length) % a.length];
  const ph = () => `080${2 + Math.floor(h("p1") * 8)}${String(1000000 + Math.floor(h("p2") * 8999999))}`;
  const mail = (n: string) => (h("e") < 0.62 ? `${n.replace(/^(Mr|Mrs|Alhaji|Chief|Dr|Alhaja)\s+/, "").toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}${Math.floor(h("n") * 90 + 10)}@example.com` : undefined);
  const person = () => `${at(["Mr", "Mrs", "Alhaji", "Chief", "Dr", "Alhaja"], "t")} ${at(FIRST, "f")} ${at(LAST, "l")}`;
  if (p.category === "residential") {
    if (h("o") < 0.58) return { name: p.name, phone: p.phone, email: mail(p.name), occupies: true, billTo: "occupant" };
    const n = person();
    return { name: n, phone: ph(), email: mail(n), occupies: false, billTo: h("b") < 0.3 ? "owner" : "occupant" };
  }
  if (p.category === "market") return { name: "Local Government Markets Department", phone: ph(), email: "markets@example.com", occupies: false, billTo: "occupant" };
  if (p.category === "institutional") return { name: h("o") < 0.5 ? "Ogun State Government" : `${p.name} Board of Trustees`, phone: ph(), email: h("e") < 0.8 ? "admin@example.com" : undefined, occupies: true, billTo: "owner" };
  if (p.category === "industrial") return { name: p.name, phone: p.phone, email: "facilities@example.com", occupies: true, billTo: "owner" };
  if (h("o") < 0.4) { const n = person(); return { name: n, phone: p.phone, email: mail(n), occupies: true, billTo: "occupant" }; }
  const n = person();
  return { name: n, phone: ph(), email: mail(n), occupies: false, billTo: "occupant" };
}

export const h01 = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (t: number | Date) => formatISO(typeof t === "number" ? new Date(t) : t);
const T = (s: string) => Date.parse(s);
export const START = new Date(2026, 6, 1); // Phase 1 pilot go-live, 1 Jul 2026
export const GATE_START = new Date(2026, 8, 1); // dump-site gate logging (Phase 2)

const FIRST = ["Adewale", "Olufunke", "Babatunde", "Kehinde", "Taiwo", "Funmilayo", "Oluwaseun", "Adebayo", "Yetunde", "Abiodun", "Folake", "Olumide", "Bukola", "Ganiyu", "Morenike", "Segun", "Temitope", "Adeola", "Ibrahim", "Rasheed", "Omolara", "Olatunji", "Damilola", "Kayode", "Mojisola", "Wasiu", "Toyin", "Femi", "Aisha", "Chinedu", "Ngozi", "Emeka", "Hauwa", "Tunde", "Ronke", "Sikiru", "Bolanle", "Gbenga", "Iyabo", "Lateef"];
const LAST = ["Ogunleye", "Adeyemi", "Okonkwo", "Balogun", "Ogunbiyi", "Adekunle", "Oyelaran", "Sodipo", "Akinola", "Bakare", "Onasanya", "Ogunsola", "Adesanya", "Odusanya", "Shittu", "Oladipo", "Lawal", "Ajayi", "Oduwole", "Osinuga", "Kuforiji", "Sonuga", "Akinyemi", "Olaniyan", "Oyebanji", "Abiodun", "Coker", "Oke", "Ilori", "Durojaiye", "Osunsanya", "Majekodunmi", "Salami", "Ojo", "Eniola"];
const STREETS = ["Obafemi Awolowo Way", "Church Street", "Old Lagos Road", "Grammar School Road", "Station Road", "Market Road", "Ring Road", "Hospital Road", "Oke-Ilewo Street", "Idiroko Road", "Ijebu-Ode Road", "Isale-Oja Street", "Unity Close", "Adebayo Crescent", "Moshalashi Street", "Akarigbo Street", "Sango Road", "Ilaro Road", "Ojulowo Street", "Olorunsogo Avenue", "Itoku Road", "Kuto Road", "Quarry Road", "Lafenwa Road"];
const BIZ = ["Provisions Store", "Pharmacy", "Eatery", "Hair Salon", "Supermarket", "Fashion House", "Printing Press", "Phone Accessories", "Bakery", "Building Materials", "Auto Spare Parts", "Hotel", "Filling Station", "Bukka", "Laundry"];
const INST = ["Community High School", "Primary Health Centre", "Local Government Secretariat", "Police Division", "Baptist Church", "Central Mosque", "Model College", "General Hospital", "Magistrate Court"];
const PSP_NAMES: [string, string][] = [
  ["Greenfield Waste Solutions Ltd", "egba"], ["Olumo Waste Movers Ltd", "egba"], ["Owu Environmental Services", "egba"], ["Egba Clean Environment Ltd", "egba"], ["Odeda Agro-Waste Co.", "egba"], ["Mowe Green Services Ltd", "egba"],
  ["Sango Haulage & Waste Ltd", "ota"], ["Ota Industrial Waste Ltd", "ota"], ["Ifo Waste Busters", "ota"], ["Gateway Refuse Logistics", "ota"], ["Tidy Hands Enterprises", "ota"],
  ["Remo Sanitation Services", "remo"], ["Remo Eco-Haul Ltd", "remo"], ["Sunrise Refuse Services", "remo"], ["Prime Wastecare Ltd", "remo"],
  ["Ijebu Green Planet Ltd", "ijebu"], ["Ijebu Waste Masters", "ijebu"], ["Itele Clean Earth Ltd", "ijebu"], ["Afinju Sanitation Ltd", "ijebu"], ["Waterside Collections Co.", "ijebu"],
  ["Yewa Environmental Co.", "yewa"], ["Ilaro Sanitary Services", "yewa"], ["Bluegate Environmental", "yewa"], ["EcoSphere Collections Ltd", "yewa"],
];
const REGION: Record<string, string[]> = { egba: ["abs", "abn", "ode", "ewe", "obo"], ota: ["ota", "ifo"], remo: ["sag", "ikn", "ren"], ijebu: ["ijo", "ine", "ijn", "ije", "odo", "ogw"], yewa: ["yen", "yes", "ima", "ipo"] };
const URBAN = new Set(["abs", "abn", "ota", "ifo", "obo", "sag", "ijo"]);
const INDUSTRIAL_LGAS = ["ota", "ifo", "obo", "sag", "ewe", "abn", "ikn"];
/** Ward go-live waves: pilot (2 wards), then LGA rollout */
const WAVES: { lgas: string[]; date: Date }[] = [
  { lgas: ["abs", "ota"], date: new Date(2026, 8, 1) },
  { lgas: ["abn", "ifo", "obo"], date: new Date(2026, 9, 1) },
  { lgas: ["sag", "ijo", "ikn"], date: new Date(2026, 10, 1) },
  { lgas: ["ijn", "yes"], date: new Date(2026, 11, 1) },
];
const SITES: { id: string; name: string; lga: string; ll: [number, number]; cap: number; wb: boolean }[] = [
  { id: "ds-saje", name: "Saje Dumpsite, Abeokuta", lga: "abn", ll: [3.322, 7.19], cap: 900, wb: true },
  { id: "ds-osi", name: "Osi-Ota Dumpsite", lga: "ota", ll: [3.205, 6.705], cap: 1100, wb: true },
  { id: "ds-sag", name: "Sagamu Interchange Dumpsite", lga: "sag", ll: [3.6, 6.8], cap: 600, wb: false },
  { id: "ds-ijo", name: "Ita-Osu Dumpsite, Ijebu-Ode", lga: "ijo", ll: [3.935, 6.835], cap: 450, wb: true },
  { id: "ds-ila", name: "Ilaro Dumpsite", lga: "yes", ll: [3.02, 6.905], cap: 250, wb: false },
];
const MATERIALS = ["PET bottles", "HDPE", "Cartons & paper", "Scrap metal", "Aluminium cans", "Glass", "Pallets & wood", "Nylon film"];
const COMPLAINT_TEXT: Record<ComplaintType, string[]> = {
  missed_pickup: ["Truck did not come on scheduled day", "Bins not emptied for over a week", "PSP skipped our street again", "Waste uncollected since last Thursday"],
  overflowing_bin: ["Communal bin overflowing at junction", "Market bin full and smelling", "Bins overflowing near school gate"],
  illegal_dumping: ["People dumping refuse on the expressway at night", "Waste dumped into drainage channel", "Heap of refuse under the bridge", "Truck offloading waste on empty plot"],
  psp_conduct: ["Collector demanding extra cash", "Crew rude to residents", "PSP spilling waste on road during pickup"],
  billing: ["Charged twice for November", "Bill amount higher than tariff", "Paid but status still shows unpaid"],
  other: ["Request for new bins", "Enquiry about recycling drop-off", "Request for sanitation sensitisation in our street"],
};

/* ── Indexes for a step ────────────────────────────────────────────── */
interface Ix {
  ward: Record<string, Ward>;
  psp: Record<string, Psp>;
  prem: Record<string, Premises>;
  premIdx: Map<string, number>;
  billIdx: Map<string, number>;
  premByWardCat: Map<string, Premises[]>;
  vehiclesByPsp: Record<string, Vehicle[]>;
  nearestSite: Record<string, string>;
  quality: Record<string, number>;
  staffByRole: Record<Role, Staff[]>;
  activeTariff: (c: Category, at: number) => Tariff;
  activeSplit: (c: Category, at: number) => SplitRule;
  allocFor: (wardId: string, c: Category, at: number) => Allocation | undefined;
}
export const pspQuality = (pspId: string) => 0.78 + h01(pspId + "q") * 0.2; // 0.78..0.98

function index(w: World): Ix {
  const ward = Object.fromEntries(w.wards.map((x) => [x.id, x]));
  const psp = Object.fromEntries(w.psps.map((x) => [x.id, x]));
  const prem: Record<string, Premises> = {};
  const premIdx = new Map<string, number>();
  const premByWardCat = new Map<string, Premises[]>();
  w.premises.forEach((p, i) => {
    prem[p.id] = p;
    premIdx.set(p.id, i);
    if (p.status === "inactive" || p.status === "duplicate_review") return;
    const k = `${p.wardId}|${p.category}`;
    (premByWardCat.get(k) ?? premByWardCat.set(k, []).get(k)!).push(p);
  });
  const billIdx = new Map<string, number>();
  w.bills.forEach((b, i) => billIdx.set(b.id, i));
  const vehiclesByPsp: Record<string, Vehicle[]> = {};
  w.vehicles.forEach((v) => (vehiclesByPsp[v.pspId] ??= []).push(v));
  const nearestSite: Record<string, string> = {};
  for (const wd of WARD_SHAPES) {
    let best = w.sites[0]?.id ?? "", bd = Infinity;
    for (const s of w.sites) {
      const d = (s.xy[0] - wd.c[0]) ** 2 + (s.xy[1] - wd.c[1]) ** 2;
      if (d < bd) (bd = d), (best = s.id);
    }
    nearestSite[wd.id] = best;
  }
  const quality = Object.fromEntries(w.psps.map((p) => [p.id, pspQuality(p.id)]));
  const staffByRole = {} as Record<Role, Staff[]>;
  w.staff.forEach((s) => (staffByRole[s.role] ??= []).push(s));
  const versioned = <X extends { category: Category; from: string; status: string }>(xs: X[]) => (c: Category, at: number) => {
    let best: X | undefined;
    for (const x of xs) if (x.category === c && (x.status === "active" || x.status === "superseded") && T(x.from) <= at && (!best || T(x.from) > T(best.from))) best = x;
    return best ?? xs.find((x) => x.category === c)!;
  };
  const allocIx = new Map<string, Allocation[]>();
  w.allocations.forEach((a) => (allocIx.get(`${a.wardId}|${a.category}`) ?? allocIx.set(`${a.wardId}|${a.category}`, []).get(`${a.wardId}|${a.category}`)!).push(a));
  return {
    ward, psp, prem, premIdx, billIdx, premByWardCat, vehiclesByPsp, nearestSite, quality, staffByRole,
    activeTariff: versioned(w.tariffs),
    activeSplit: versioned(w.splits),
    allocFor: (wardId, c, at) => allocIx.get(`${wardId}|${c}`)?.find((a) => T(a.from) <= at && (!a.to || T(a.to) > at)),
  };
}

/* ── Static world ──────────────────────────────────────────────────── */
export function buildWorld(now: Date, seed = 20261214): World {
  const rnd = mulberry32(seed);
  const pick = <X,>(a: readonly X[]) => a[Math.floor(rnd() * a.length)];
  const int = (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1));
  const chance = (p: number) => rnd() < p;
  const person = () => `${pick(FIRST)} ${pick(LAST)}`;
  const phone = () => `080${int(2, 9)}${int(1000000, 9999999)}`;
  const at0 = iso(new Date(2026, 5, 15, 9));

  const lgas: Lga[] = LGA_SHAPES.map((l) => ({ id: l.id, name: l.name }));
  const lgaCode = (id: string) => id.toUpperCase();
  const liveDate = (lga: string) => WAVES.find((wv) => wv.lgas.includes(lga))?.date ?? null;
  const wards: Ward[] = WARD_SHAPES.map((ws) => {
    const pilot = (ws.lga === "abs" && ws.name === "Ibara I") || (ws.lga === "ota" && ws.name === "Sango");
    const ld = pilot ? START : liveDate(ws.lga);
    const urban = URBAN.has(ws.lga);
    const dense = Math.max(0.5, Math.min(2.2, 900 / Math.max(ws.area, 120)));
    return {
      id: ws.id,
      lgaId: ws.lga,
      no: ws.no,
      name: ws.name,
      code: `${lgaCode(ws.lga)}-${String(ws.no).padStart(2, "0")}`,
      liveFrom: ld && ld <= now ? iso(ld) : ld ? iso(ld) : null,
      pilot,
      estPremises: Math.round((urban ? 30 : 14) * dense * (0.8 + rnd() * 0.5)),
    };
  });

  /* staff */
  let sc = 0;
  const staff: Staff[] = [];
  const mk = (role: Role, dept: Staff["dept"], lgaIds: string[] = [], trained = true, fixed?: string) => {
    const name = fixed ?? person();
    const [f, l] = name.split(" ");
    staff.push({ id: `st${++sc}`, name, email: `${f}.${l}${sc}@ogwama.og.gov.ng`.toLowerCase(), phone: phone(), role, dept, lgaIds, status: "active", trained });
  };
  mk("EXECUTIVE", "Executive");
  mk("OPS_DIRECTOR", "Operations");
  mk("OPS_OFFICER", "Operations");
  mk("OPS_OFFICER", "Operations");
  mk("OPS_OFFICER", "Operations");
  mk("FINANCE_OFFICER", "Finance");
  mk("FINANCE_OFFICER", "Finance");
  mk("FINANCE_APPROVER", "Finance");
  mk("FINANCE_APPROVER", "Finance");
  mk("COMMERCIAL_OFFICER", "Commercial");
  mk("COMMERCIAL_OFFICER", "Commercial");
  mk("PLANNING_ANALYST", "Planning");
  mk("PLANNING_ANALYST", "Planning");
  mk("RECYCLING_OFFICER", "Recycling");
  mk("SUPER_ADMIN", "Admin");
  const sanGroups = [["abs", "abn"], ["ota", "ifo"], ["obo", "ewe", "ode"], ["sag", "ikn", "ren"], ["ijo", "ine", "odo"], ["ijn", "ije", "ogw"], ["yes", "ipo"], ["yen", "ima"]];
  sanGroups.forEach((g, i) => mk("SANITATION_OFFICER", "Sanitation", g, i < 6));
  const enfGroups = [["abs", "abn", "ode"], ["ota", "ifo"], ["obo", "ewe", "sag"], ["ikn", "ren", "ijo"], ["ine", "ijn", "ije", "odo", "ogw"], ["yes", "yen", "ima", "ipo"]];
  enfGroups.forEach((g, i) => mk("ENFORCEMENT_OFFICER", "Enforcement", g, i < 5));
  mk("ENFORCEMENT_SUPERVISOR", "Enforcement");
  mk("ENFORCEMENT_SUPERVISOR", "Enforcement");

  /* PSPs */
  const psps: Psp[] = PSP_NAMES.map(([name, region], i) => {
    const id = `psp${String(i + 1).padStart(2, "0")}`;
    const lgaBase = REGION[region][i % REGION[region].length];
    const issued = new Date(2026, int(0, 11), int(1, 28));
    const expires = addDays(issued, 365);
    if (expires < now) expires.setFullYear(expires.getFullYear() + 1);
    const docs = PSP_DOCS.map((d) => ({ type: d.type, label: d.label, uploadedAt: iso(addDays(issued, -int(5, 40))), status: "verified" as const }));
    return {
      id,
      code: `PSP-${String(i + 1).padStart(3, "0")}`,
      name,
      cac: `RC ${int(300000, 1900000)}`,
      tin: `${int(10000000, 29999999)}-0001`,
      contact: person(),
      phone: phone(),
      email: `ops@${name.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 14)}.ng`,
      address: `${int(2, 90)} ${pick(STREETS)}, ${LGA_SHAPES.find((l) => l.id === lgaBase)!.name}`,
      lgaBase,
      categories: ["residential", "commercial"],
      licence: { no: `OGWAMA/PSP/${issued.getFullYear()}/${String(i + 1).padStart(3, "0")}`, status: "active", issuedAt: iso(issued), expiresAt: iso(expires), fee: 25000000, paidAt: iso(issued) },
      bank: { name: pick(["Access Bank", "GTBank", "First Bank", "Zenith Bank", "UBA", "Wema Bank", "Sterling Bank"]), account: `0${int(100000000, 999999999)}`, subaccount: `ACCT_${(i * 7919).toString(36)}og` },
      capacity: int(9, 16) * 100,
      receiptSeries: { prefix: `R${String(i + 1).padStart(2, "0")}`, from: 1, to: 5000, next: 1 },
      docs,
      joinedAt: iso(new Date(int(2017, 2024), int(0, 11), int(1, 28))),
    };
  });
  // scenario: licence expiring, in grace, suspended; two pending registrations + one renewal
  const setExp = (i: number, days: number) => (psps[i].licence.expiresAt = iso(addDays(now, days)));
  setExp(3, 24);
  setExp(13, 52);
  setExp(16, 6);
  setExp(22, -12); // in grace
  setExp(19, -48); // beyond grace → suspended
  psps[19].licence.status = "suspended";
  psps[7].categories = ["industrial", "commercial"];
  psps[7].vendorLicence = { no: "OGWAMA/VND/2026/004", status: "active", expiresAt: iso(addDays(now, 210)) };
  psps[1].categories.push("market");
  psps[9].categories.push("market", "institutional");
  psps[12].categories.push("industrial");
  psps[16].application = { kind: "renewal", submittedAt: iso(addDays(now, -3)), submittedBy: psps[16].contact, checklist: Object.fromEntries(PSP_CHECKLIST.map((c, k) => [c, k < 2])) };
  const pend = (name: string, base: string, n: number, kind: "new", verified: boolean) => {
    const id = `psp${String(psps.length + 1).padStart(2, "0")}`;
    const docs = PSP_DOCS.map((d, k) => ({ type: d.type, label: d.label, uploadedAt: iso(addDays(now, -n)), status: (k === 3 && !verified ? "missing" : "pending") as "missing" | "pending" }));
    psps.push({
      id, code: `PSP-${String(psps.length + 1).padStart(3, "0")}`, name, cac: `RC ${int(1500000, 1990000)}`, tin: `${int(30000000, 39999999)}-0001`, contact: person(), phone: phone(),
      email: `info@${name.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 12)}.ng`, address: `${int(2, 60)} ${pick(STREETS)}, ${LGA_SHAPES.find((l) => l.id === base)!.name}`, lgaBase: base,
      categories: ["residential"], licence: { no: "—", status: "pending", issuedAt: iso(now), expiresAt: iso(addDays(now, 365)), fee: 25000000 },
      bank: { name: "Wema Bank", account: `0${int(100000000, 999999999)}`, subaccount: "" }, capacity: 800, receiptSeries: { prefix: `R${psps.length + 1}`, from: 1, to: 5000, next: 1 },
      docs, joinedAt: iso(addDays(now, -n)),
      application: { kind, submittedAt: iso(addDays(now, -n)), submittedBy: "Company admin", checklist: Object.fromEntries(PSP_CHECKLIST.map((c, k) => [c, verified && k < 5])), ...(verified ? { verifiedBy: "st3", verifiedAt: iso(addDays(now, -1)) } : {}) },
    });
  };
  pend("Imeko Clean Ventures Ltd", "ima", 6, "new", false);
  pend("Ogere Waste Logistics", "ikn", 9, "new", true);

  /* vehicles */
  const vehicles: Vehicle[] = [];
  const LGA_PLATE = ["ABK", "AAB", "OTA", "IFO", "SMG", "JBD", "LAR", "AYT", "EWK", "MWE"];
  psps.forEach((p, pi) => {
    if (p.licence.status === "pending") return;
    const n = int(3, 9);
    for (let k = 0; k < n; k++) {
      const type = k === 0 ? "Compactor" : pick(["Compactor", "Compactor", "Tipper", "Open truck", "Roll-on/off", "Tricycle"] as const);
      vehicles.push({
        id: `v${vehicles.length + 1}`, pspId: p.id, plate: `${pick(LGA_PLATE)}-${int(100, 999)}${String.fromCharCode(65 + int(0, 25))}${String.fromCharCode(65 + int(0, 25))}`,
        type, capacityT: type === "Compactor" ? pick([10, 12, 15]) : type === "Tricycle" ? 0.5 : pick([5, 7, 10]), chassis: `WDB${int(10000000, 99999999)}${pi}`,
        inspection: chance(0.85) ? "passed" : chance(0.6) ? "due" : "failed", inspectedAt: iso(addDays(now, -int(10, 300))), driver: person(), tag: `TAG-${(vehicles.length + 1000).toString(16).toUpperCase()}`,
      });
    }
  });

  /* allocations: ward × category → one PSP (no overlap) */
  const allocations: Allocation[] = [];
  const opsId = "st3";
  const activePsps = psps.filter((p) => p.licence.status !== "pending");
  const regionOf = (lga: string) => Object.entries(REGION).find(([, l]) => l.includes(lga))![0];
  const pool = (lga: string) => activePsps.filter((p) => PSP_NAMES.find(([n]) => n === p.name)?.[1] === regionOf(lga));
  const gapWards = new Set<string>();
  LGA_SHAPES.forEach((l, li) => {
    const ps = pool(l.id);
    const lw = wards.filter((w) => w.lgaId === l.id);
    const resA = ps[li % ps.length], resB = ps[(li + 1) % ps.length], com = ps[(li + 2) % ps.length];
    lw.forEach((w) => {
      const from = iso(new Date(2025, int(0, 11), 1));
      const days = w.no % 2 ? [1, 4] : [2, 5];
      if (!(["ima", "ogw", "ipo"].includes(l.id) && w.no % 5 === 0)) {
        allocations.push({ id: `al${allocations.length + 1}`, wardId: w.id, category: "residential", pspId: (w.no <= lw.length / 2 ? resA : resB).id, from, by: opsId, days, window: [6, 10] });
      } else gapWards.add(w.id);
      if (!(["ima", "ogw", "ipo", "yen", "ije"].includes(l.id) && w.no % 3 === 0)) allocations.push({ id: `al${allocations.length + 1}`, wardId: w.id, category: "commercial", pspId: com.id, from, by: opsId, days: [1, 3, 5], window: [18, 21] });
      if (URBAN.has(l.id) && w.no % 3 === 1) {
        const mp = activePsps.find((p) => p.categories.includes("market") && regionOf(p.lgaBase) === regionOf(l.id)) ?? com;
        allocations.push({ id: `al${allocations.length + 1}`, wardId: w.id, category: "market", pspId: mp.id, from, by: opsId, days: [3, 6], window: [20, 23] });
      }
      if (URBAN.has(l.id)) allocations.push({ id: `al${allocations.length + 1}`, wardId: w.id, category: "institutional", pspId: com.id, from, by: opsId, days: [2], window: [9, 13] });
      if (INDUSTRIAL_LGAS.includes(l.id) && w.no % 2 === 0) {
        const ip = ["ota", "ifo", "ewe", "abn"].includes(l.id) ? psps[7] : psps[12];
        allocations.push({ id: `al${allocations.length + 1}`, wardId: w.id, category: "industrial", pspId: ip.id, from, by: "st10", days: [1, 4], window: [8, 12] });
      }
    });
  });
  // a reassignment in history (FR-034)
  const re = allocations.find((a) => a.wardId === "abn-04" && a.category === "residential");
  if (re) {
    const other = pool("abn").find((p) => p.id !== re.pspId)!;
    allocations.push({ ...re, id: `al${allocations.length + 1}`, from: iso(new Date(2026, 7, 1)), pspId: other.id, reason: "Previous PSP fleet below capacity for ward", by: "st2" });
    re.to = iso(new Date(2026, 7, 1));
  }

  /* parents (estates, CDCs, markets, industrial estates) */
  const parents: Parent[] = [];
  const ESTATES = ["Olorunsogo Estate", "Unity Estate", "Ibara Housing Estate", "OPIC Estate", "Kemta Housing Estate", "Asero Housing Estate", "Ogunbiyi Estate", "Gateway City Estate", "Havilah Estate", "Redemption Estate", "Ilupeju Estate"];
  const MARKETS = ["Kuto Market", "Itoku Market", "Lafenwa Market", "Sango Market", "Ifo Main Market", "Sabo Market", "Oja-Oba Market", "Ita-Osu Market", "Ilaro Main Market", "Owode Market"];
  wards.forEach((w, i) => {
    if (!URBAN.has(w.lgaId)) return;
    if (i % 4 === 0) parents.push({ id: `pa${parents.length + 1}`, type: "estate", name: ESTATES[parents.length % ESTATES.length].replace("Estate", `Estate ${w.name}`.includes("Estate") ? "Estate" : "Estate"), wardId: w.id, manager: person(), phone: phone(), bank: "GTBank", bulkPay: i % 8 === 0 });
    if (i % 7 === 0) parents.push({ id: `pa${parents.length + 1}`, type: "cdc", name: `${w.name} CDC`, wardId: w.id, manager: person(), phone: phone(), bulkPay: i % 14 === 0 });
    if (i % 3 === 1 && i % 9 === 1) parents.push({ id: `pa${parents.length + 1}`, type: "market", name: MARKETS[parents.length % MARKETS.length], wardId: w.id, manager: person(), phone: phone(), bulkPay: false });
  });
  ["ota", "ifo", "obo", "sag"].forEach((l, k) => {
    const w = wards.find((x) => x.lgaId === l && x.no === 2)!;
    parents.push({ id: `pa${parents.length + 1}`, type: "industrial_estate", name: `${["Agbara", "Ifo-Ibogun", "Ogere-Mowe", "Sagamu Interchange"][k]} Industrial Estate`, wardId: w.id, manager: person(), phone: phone(), bulkPay: false });
  });
  // de-dupe estate names
  const seenNames = new Map<string, number>();
  parents.forEach((p) => {
    const n = (seenNames.get(p.name) ?? 0) + 1;
    seenNames.set(p.name, n);
    if (n > 1) p.name = `${p.name} Phase ${n}`;
  });

  /* premises register */
  const premises: Premises[] = [];
  const sanBy = (lga: string) => staff.find((s) => s.role === "SANITATION_OFFICER" && s.lgaIds.includes(lga))?.id ?? "st3";
  const counters: Record<string, number> = {};
  const addPrem = (w: Ward, category: Category, at: Date, extra: Partial<Premises> = {}) => {
    counters[w.id] = (counters[w.id] ?? 0) + 1;
    const xy = pointInWard(w.id, rnd);
    const n = counters[w.id];
    const name =
      category === "residential" ? `${pick(["Mr", "Mrs", "Alhaji", "Chief", "Dr", "Mrs", "Mr"])} ${pick(FIRST)} ${pick(LAST)}` :
      category === "commercial" ? `${pick(LAST)} ${pick(BIZ)}` :
      category === "market" ? `${w.name} Market Stalls Block ${String.fromCharCode(64 + ((n % 6) + 1))}` :
      category === "institutional" ? `${w.name} ${pick(INST)}` : `Industrial premises ${n}`;
    const units = category === "residential" ? pick([1, 1, 2, 2, 3, 4, 6]) : category === "commercial" ? pick([1, 1, 1, 2, 3]) : category === "market" ? int(8, 30) : 1;
    const p: Premises = {
      id: `pr${premises.length + 1}`,
      pid: `OG-${w.code.replace("-", "")}-${String(n).padStart(5, "0")}`,
      wardId: w.id, category, name,
      address: `${int(1, 120)} ${pick(STREETS)}, ${w.name}`,
      postcode: `${110000 + LGA_SHAPES.findIndex((l) => l.id === w.lgaId) * 1000 + w.no * 10 + int(0, 9)}`,
      xy, gps: unproject(xy),
      occupants: category === "residential" ? units * int(3, 7) : int(3, 60),
      units, status: "verified",
      enumeratedAt: iso(at), enumeratedBy: sanBy(w.lgaId), verifiedAt: iso(addDays(at, int(1, 12))),
      phone: phone(),
      owner: undefined as unknown as Owner,
      ...extra,
    };
    p.owner = ownerFor(p);
    premises.push(p);
    return p;
  };
  for (const w of wards) {
    const live = w.liveFrom ? new Date(w.liveFrom) : null;
    const urban = URBAN.has(w.lgaId);
    const target = live ? Math.round(w.estPremises * (0.88 + rnd() * 0.12)) : Math.round(w.estPremises * (["yen", "ren", "ode", "ewe"].includes(w.lgaId) ? 0.25 + rnd() * 0.4 : rnd() * 0.22));
    const estate = parents.find((p) => p.wardId === w.id && p.type === "estate");
    const cdc = parents.find((p) => p.wardId === w.id && p.type === "cdc");
    const market = parents.find((p) => p.wardId === w.id && p.type === "market");
    for (let k = 0; k < target; k++) {
      const r = rnd();
      const category: Category = r < (urban ? 0.7 : 0.82) ? "residential" : r < 0.93 ? "commercial" : r < 0.97 && market ? "market" : urban ? "institutional" : "commercial";
      const enumerated = live ? addDays(live, -int(10, 70)) : addDays(now, -int(1, 120));
      const p = addPrem(w, category, enumerated, {
        parentId: category === "residential" && estate && chance(0.35) ? estate.id : category === "residential" && cdc && chance(0.2) ? cdc.id : category === "market" ? market?.id : undefined,
        field: !urban && chance(0.35) ? true : urban && chance(0.06) ? true : undefined,
        waiver: category === "institutional" && chance(0.4) ? "public_institution" : category === "residential" && chance(0.03) ? "low_income" : undefined,
      });
      if (live) {
        p.sticker = { batch: `QR-${format(enumerated, "yyMM")}-${w.code}`, issuedAt: iso(addDays(enumerated, int(2, 14))), status: "active" };
      } else {
        // enumeration in progress: mostly unverified
        if (chance(0.55)) { p.status = "unverified"; delete p.verifiedAt; }
      }
    }
  }
  // a few unverified & duplicates in live wards (merge queue, FR-042)
  for (let k = 0; k < 26; k++) {
    const base = premises[int(0, premises.length - 1)];
    const w = wards.find((x) => x.id === base.wardId)!;
    if (!w.liveFrom) continue;
    const dupe = addPrem(w, base.category, addDays(now, -int(1, 20)), { status: "duplicate_review", duplicateOf: base.id, name: base.name, address: base.address.replace(/^\d+/, String(Number(base.address.match(/^\d+/)?.[0] ?? 1) + (chance(0.5) ? 0 : 1))) });
    dupe.xy = [+(base.xy[0] + (rnd() - 0.5) * 0.2).toFixed(1), +(base.xy[1] + (rnd() - 0.5) * 0.2).toFixed(1)];
    dupe.gps = unproject(dupe.xy);
    delete dupe.verifiedAt;
  }
  for (let k = 0; k < 60; k++) {
    const p = premises[int(0, premises.length - 1)];
    if (p.status === "verified" && chance(0.5) && p.wardId && wards.find((w) => w.id === p.wardId)?.liveFrom) { p.status = "unverified"; delete p.verifiedAt; }
  }

  /* dump sites, industries, vendors, recycling */
  const gk = () => person();
  const sites: DumpSite[] = SITES.map((s) => ({ id: s.id, name: s.name, lgaId: s.lga, xy: project(s.ll[0], s.ll[1]).map((n) => +n.toFixed(1)) as [number, number], hours: s.cap > 500 ? "06:00 – 22:00" : "07:00 – 19:00", gatekeepers: [gk(), gk()], capacityT: s.cap, fee: 0, weighbridge: s.wb }));
  const scavengers: Scavenger[] = [];
  sites.forEach((s) => {
    for (let k = 0; k < int(8, 26); k++) scavengers.push({ id: `sv${scavengers.length + 1}`, name: person(), siteId: s.id, idNo: `SCV-${s.id.slice(3, 6).toUpperCase()}-${String(k + 1).padStart(3, "0")}`, registeredAt: iso(addDays(GATE_START, int(0, 60))), lastSeen: iso(addDays(now, -int(0, 20))) });
  });
  const vendors: Vendor[] = [
    "PET Recyclers Ogun Ltd", "Metalcorp Scrap Ltd", "Paperloop Nigeria", "GreenCycle Polymers", "Agbara Scrap Merchants", "Abeokuta Glass Reclaim", "EcoPallet Works", "Ifo Plastics Recovery",
  ].map((name, i) => ({ id: `vn${i + 1}`, code: `VND-${String(i + 1).padStart(3, "0")}`, name, materials: [MATERIALS[i % MATERIALS.length], MATERIALS[(i + 3) % MATERIALS.length]], licence: { no: `OGWAMA/VND/2026/${String(i + 10).padStart(3, "0")}`, status: i === 6 ? "grace" : "active", expiresAt: iso(addDays(now, i === 6 ? -9 : int(40, 330))) }, phone: phone() }));
  vendors.push({ id: `vn9`, code: "VND-009", name: psps[7].name, materials: ["Scrap metal", "HDPE"], licence: { ...psps[7].vendorLicence! }, pspId: psps[7].id, phone: psps[7].phone });
  const SECTORS = ["Food & beverage", "Plastics", "Paints & coatings", "Steel & metals", "Packaging", "Pharmaceuticals", "Building materials", "Textiles"];
  const IND_NAMES = ["Agbara Foods", "Sango Plastics", "Ota Paints & Coatings", "Ifo Rolling Mills", "Ogere Packaging", "Mowe Pharma", "Sagamu Cement Products", "Ewekoro Bricks", "Lafenwa Textiles", "Ibogun Beverages", "Igbesa Steel", "Owode Polymers", "Ikenne Breweries", "Atan Cartons", "Ilogbo Chemicals", "Arigbajo Foods", "Ofada Rice Mills", "Kobape Feeds"];
  const industries: Industry[] = IND_NAMES.map((name, i) => {
    const lga = INDUSTRIAL_LGAS[i % INDUSTRIAL_LGAS.length];
    const w = wards.filter((x) => x.lgaId === lga && x.no % 2 === 0)[i % 3] ?? wards.find((x) => x.lgaId === lga)!;
    const prem = addPrem(w, "industrial", addDays(START, -int(10, 60)), { name: `${name} Ltd`, parentId: parents.find((p) => p.type === "industrial_estate" && p.wardId === w.id)?.id });
    prem.sticker = { batch: `QR-IND-${w.code}`, issuedAt: prem.enumeratedAt, status: "active" };
    const alloc = allocations.find((a) => a.wardId === w.id && a.category === "industrial" && !a.to);
    const vs = [vendors[i % 8].id, vendors[(i + 3) % 8].id].slice(0, chance(0.6) ? 2 : 1);
    return { id: `in${i + 1}`, name: `${name} Ltd`, sector: SECTORS[i % SECTORS.length], wardId: w.id, premisesId: prem.id, pspId: alloc?.pspId ?? psps[7].id, vendorIds: vs, monthlyRecyclableKg: int(4, 60) * 100, contact: person() };
  });
  const centres: RecyclingCentre[] = ["abs-05", "ota-03", "ifo-02", "abn-08", "sag-04", "ijo-06", "yes-02", "obo-07"].map((wid, i) => {
    const w = wards.find((x) => x.id === wid) ?? wards[i * 20];
    const cap = int(40, 160);
    return { id: `rc${i + 1}`, name: `${w.name} Community Recycling Centre`, wardId: w.id, capacityT: cap, throughput: Array.from({ length: 6 }, (_, k) => Math.round(cap * (0.3 + k * 0.08 + rnd() * 0.15))), aggregators: int(3, 18) };
  });

  /* tariffs & splits (versioned) */
  const tariffs: Tariff[] = (Object.keys(OPENING_TARIFF) as Category[]).map((c, i) => ({ id: `tf${i + 1}`, category: c, cycle: "monthly", amount: OPENING_TARIFF[c] * 100, from: iso(new Date(2026, 5, 1)), proposedBy: "st6", proposedAt: at0, approvals: [{ by: "st8", at: at0 }, { by: "st1", at: at0 }], status: "active" }));
  const splits: SplitRule[] = (Object.keys(OPENING_SPLIT) as Category[]).map((c, i) => ({ id: `sp${i + 1}`, category: c, pspPct: OPENING_SPLIT[c], from: iso(new Date(2026, 5, 1)), proposedBy: "st6", proposedAt: at0, approvals: [{ by: "st8", at: at0 }, { by: "st1", at: at0 }], status: "active" }));
  // a pending tariff change awaiting second approver
  tariffs.push({ id: "tf6", category: "market", cycle: "monthly", amount: 350000, from: iso(startOfMonth(addDays(now, 40))), proposedBy: "st6", proposedAt: iso(addDays(now, -2)), approvals: [{ by: "st8", at: iso(addDays(now, -1)) }], status: "pending", note: "Market associations requested stall-based pricing; ₦3,500 per stall" });
  splits.push({ id: "sp6", category: "commercial", pspPct: 78, from: iso(startOfMonth(addDays(now, 40))), proposedBy: "st7", proposedAt: iso(addDays(now, -4)), approvals: [], status: "pending", note: "Fund e-receipt printing at agency service points" });

  const settings: Settings = {
    eChargeRate: 0.01, eChargeCap: 200000, providerFeeRate: 0.015, providerFeeFlat: 10000, providerFeeCap: 200000,
    waivers: { low_income: true, public_institution: true },
    settlementEveryDays: 2, remitWindowDays: 3, remitBlockAfter: 2, disputeWindowH: 48, varianceThreshold: 0.1, licenceGraceDays: 30, licenceReminders: [60, 30, 7],
    reverifyMonths: 12, duplicateRadiusM: 20, qrTokenMinutes: 30, gateFee: 0,
    sla: Object.fromEntries(Object.entries(COMPLAINT_META).map(([k, v]) => [k, v.sla])) as Settings["sla"],
    targetMonthlyCollection: 4500000000,
    history: [{ at: at0, by: "st15", text: "Initial configuration loaded for pilot" }],
  };

  return {
    clock: iso(START), lgas, wards, staff, psps, vehicles, allocations, requests: [], parents, premises, bills: [], payments: [], settlements: [], batches: [], recon: [], refunds: [], runs: [], disputes: [], complaints: [],
    sites, gateLogs: [], scavengers, cases: [], industries, vendors, manifests: [], centres, outreach: [], tariffs, splits, settings, audit: [], notifications: [], feed: [], accounts: [], notices: [], seq: 1,
  };
}

/* ── Time stepping ─────────────────────────────────────────────────── */
export interface StepOpts {
  live?: boolean; // emit feed items + notifications
  rnd: () => number;
  /** limit generated volume on very short ticks (live mode) */
}

/** Advance the world from its clock to `toT`. Mutates `w` copy-on-write: arrays must already be fresh copies. */
export function advance(w: World, toT: number, opts: StepOpts) {
  const fromT = T(w.clock);
  if (toT <= fromT) return;
  const ix = index(w);
  let t = fromT;
  while (t < toT) {
    const dayStart = startOfDay(new Date(t)).getTime();
    const segEnd = Math.min(toT, dayStart + DAY);
    segment(w, ix, t, segEnd, opts);
    t = segEnd;
  }
  w.clock = iso(toT);
  // keep transient lists bounded
  if (w.feed.length > 80) w.feed.length = 80;
  if (w.notifications.length > 120) w.notifications.length = 120;
}

function segment(w: World, ix: Ix, a: number, b: number, o: StepOpts) {
  const rnd = o.rnd;
  const pick = <X,>(xs: readonly X[]) => xs[Math.floor(rnd() * xs.length)];
  const int = (lo: number, hi: number) => Math.floor(lo + rnd() * (hi - lo + 1));
  const chance = (p: number) => rnd() < p;
  const id = (p: string) => `${p}${(w.seq++).toString(36)}`;
  const day = startOfDay(new Date(a));
  const D = day.getTime();
  const crossed = (h: number) => a <= D + h * HOUR && D + h * HOUR < b;
  const frac = (b - a) / DAY;
  const within = (lo = a, hi = b) => lo + rnd() * (hi - lo);
  const working = !isWeekend(day);
  const ymd = format(day, "yyyy-MM-dd");
  const feed = (f: Omit<FeedItem, "id">) => o.live && w.feed.unshift({ id: id("f"), ...f });
  const notify = (to: Notification["to"], text: string, tone: Notification["tone"] = "info", href?: string, at = b) => w.notifications.unshift({ id: id("n"), at: iso(Math.min(at, b)), to, text, tone, href });
  const isLive = (wardId: string, at: number) => {
    const lf = ix.ward[wardId].liveFrom;
    return !!lf && T(lf) <= at;
  };

  /* 00:00 — billing cycle, overdue flags, schedule runs */
  if (crossed(0)) {
    const first = day.getDate() === 1;
    const goLive = new Set(w.wards.filter((x) => x.liveFrom && startOfDay(new Date(x.liveFrom)).getTime() === D).map((x) => x.id));
    if (first || goLive.size) {
      const period = format(day, "yyyy-MM");
      for (const p of w.premises) {
        if (p.status === "inactive" || p.status === "duplicate_review") continue;
        if (!(first ? isLive(p.wardId, D + 1) : goLive.has(p.wardId))) continue;
        const tf = ix.activeTariff(p.category, D);
        const sp = ix.activeSplit(p.category, D);
        const al = ix.allocFor(p.wardId, p.category, D) ?? ix.allocFor(p.wardId, "commercial", D);
        if (!al) continue;
        const bill: Bill = { id: id("b"), premisesId: p.id, period, amount: tf.amount * p.units, issuedAt: iso(D + HOUR), dueAt: iso(D + 15 * DAY), status: "open", tariffId: tf.id, splitId: sp.id, pspId: al.pspId };
        ix.billIdx.set(bill.id, w.bills.length);
        w.bills.push(bill);
      }
      if (goLive.size) goLive.forEach((wid) => notify("ALL", `${ix.ward[wid].name} (${ix.ward[wid].code}) is live on the digital channel — bills issued`, "good", `/map?ward=${wid}`, D + HOUR));
    }
    for (let i = 0; i < w.bills.length; i++) {
      const bl = w.bills[i];
      if (bl.status === "open" && T(bl.dueAt) < D) w.bills[i] = { ...bl, status: "overdue" };
    }
    // schedule today's runs
    const dow = day.getDay();
    for (const al of w.allocations) {
      if (al.to && T(al.to) <= D) continue;
      if (T(al.from) > D || !al.days.includes(dow) || !isLive(al.wardId, D) || al.category === "institutional") continue;
      const prem = ix.premByWardCat.get(`${al.wardId}|${al.category}`) ?? [];
      if (!prem.length) continue;
      const vs = ix.vehiclesByPsp[al.pspId] ?? [];
      w.runs.push({
        id: id("r"), wardId: al.wardId, pspId: al.pspId, category: al.category, date: ymd, window: al.window, status: "scheduled", scheduled: prem.length, served: 0, residentConfirmed: 0, disputed: 0, weightKg: 0,
        sep: { recyclable: 0, biodegradable: 0, nonBio: 0, disposable: 0 }, vehicleId: vs.length ? pick(vs).id : "",
      });
    }
    // licence reminders (60/30/7 days) & grace
    for (const p of w.psps) {
      const left = Math.round((T(p.licence.expiresAt) - D) / DAY);
      if (w.settings.licenceReminders.includes(left)) notify("OPS_OFFICER", `${p.name}: licence expires in ${left} days — renewal reminder sent`, "warning", `/psps/${p.id}`, D + 7 * HOUR);
      if (left === -w.settings.licenceGraceDays && p.licence.status !== "suspended") {
        p.licence = { ...p.licence, status: "suspended" };
        notify("OPS_DIRECTOR", `${p.name} suspended after grace period — its wards are flagged for reassignment`, "critical", `/psps/${p.id}`, D + 7 * HOUR);
      }
    }
    // daily reconciliation exceptions (FR-059)
    if (w.payments.length && chance(0.55)) {
      const kinds: ReconException["kind"][] = ["missing_webhook", "amount_mismatch", "bank_credit_missing", "duplicate_webhook", "unsettled"];
      const fin = ix.staffByRole.FINANCE_OFFICER ?? [];
      for (let k = 0; k < int(1, 2); k++) {
        const pay = w.payments[w.payments.length - 1 - int(0, Math.min(300, w.payments.length - 1))];
        w.recon.push({ id: id("x"), date: iso(D + 6 * HOUR), kind: pick(kinds), ref: pay.ref, amount: pay.amount, ownerId: fin.length ? pick(fin).id : "st6", dueAt: iso(D + 2 * DAY), status: "open" });
      }
    }
    for (let i = 0; i < w.recon.length; i++) if (w.recon[i].status === "open" && T(w.recon[i].date) < D - DAY && chance(0.45)) w.recon[i] = { ...w.recon[i], status: "resolved", note: "Matched against provider statement" };
    // manifests (FR-022)
    for (const ind of w.industries) {
      if (!chance(1 / 9)) continue;
      const vendorId = chance(0.05) ? pick(w.vendors.filter((v) => !ind.vendorIds.includes(v.id))).id : pick(ind.vendorIds);
      const both = T(iso(D)) < Date.now() - 3 * DAY || chance(0.6);
      w.manifests.push({
        id: id("mf"), no: `MF-${format(day, "yyMMdd")}-${w.manifests.length + 1}`, industryId: ind.id, vendorId, material: pick(MATERIALS), weightKg: int(2, 40) * 50, date: iso(D + 11 * HOUR),
        industryConfirmed: true, vendorConfirmed: both, version: 1, flag: ind.vendorIds.includes(vendorId) ? (chance(0.04) ? "weight_mismatch" : undefined) : "non_designated",
      });
    }
    // sanitation outreach (FR-121)
    if (working) {
      for (const s of ix.staffByRole.SANITATION_OFFICER ?? []) {
        if (!chance(0.35)) continue;
        const ws = w.wards.filter((x) => s.lgaIds.includes(x.lgaId));
        const wd = pick(ws);
        w.outreach.push({ id: id("o"), wardId: wd.id, date: iso(D + 10 * HOUR), audience: pick(["Residents' association", "Market women", "Community leaders", "Schools", "Religious centre", "Estate residents"]), reached: int(15, 220), officerId: s.id, followUpEnumeration: !wd.liveFrom && chance(0.6) });
      }
    }
  }

  /* 10:00 — estate / CDC bulk payment (FR-057) on the 5th */
  if (crossed(10) && day.getDate() === 5) {
    const bulk = new Set(w.parents.filter((p) => p.bulkPay).map((p) => p.id));
    const byParent = new Map<string, number[]>();
    w.bills.forEach((bl, i) => {
      if (bl.status === "paid") return;
      const pr = ix.prem[bl.premisesId];
      if (pr?.parentId && bulk.has(pr.parentId)) (byParent.get(pr.parentId) ?? byParent.set(pr.parentId, []).get(pr.parentId)!).push(i);
    });
    const at = D + 10 * HOUR + int(0, 50) * 60_000;
    byParent.forEach((idxs, pid) => {
      if (!chance(0.9)) return;
      idxs.forEach((i) => pay(i, "estate_bulk", at));
      const par = w.parents.find((p) => p.id === pid)!;
      feed({ at: iso(at), kind: "payment", text: `${par.name} bulk payment allocated to ${idxs.length} premises`, wardId: par.wardId });
    });
  }

  /* payments through the day (hazard per open bill) */
  const bulkParents = new Set(w.parents.filter((x) => x.bulkPay).map((x) => x.id));
  const monthsLive: Record<string, number> = {};
  for (const wd of w.wards) if (wd.liveFrom) monthsLive[wd.id] = differenceInCalendarMonths(day, new Date(wd.liveFrom)) + (wd.pilot ? 1 : 0);
  for (let i = 0; i < w.bills.length; i++) {
    const bl = w.bills[i];
    if (bl.status === "paid") continue;
    const pr = ix.prem[bl.premisesId];
    if (!pr) continue;
    if (pr.parentId && bulkParents.has(pr.parentId)) continue;
    const months = monthsLive[pr.wardId] ?? 0;
    const catF = { residential: 1, commercial: 1.06, market: 0.86, institutional: 0.95, industrial: 1.08 }[pr.category];
    const adoption = Math.min(0.9, (0.42 + 0.11 * months) * catF);
    if (h01(pr.id) > adoption && !chance(0.002)) continue;
    const age = (a - T(bl.issuedAt)) / DAY;
    const hz = age < 6 ? 0.07 : age < 15 ? 0.11 : age < 30 ? 0.05 : 0.025;
    if (!chance(hz * frac * 1.2)) continue;
    const hour = 7 + rnd() * 15;
    const at = Math.max(a, Math.min(b - 1, D + hour * HOUR));
    pay(i, pr.field ? (chance(0.6) ? "field_cash" : "field_pos") : pick(["transfer", "transfer", "transfer", "card", "card", "ussd", "ussd", "mobile_money"] as const), at);
  }

  function pay(i: number, channel: Channel, at: number) {
    const bl = w.bills[i];
    const pr = ix.prem[bl.premisesId];
    const ward = ix.ward[pr.wardId];
    const sp = w.splits.find((x) => x.id === bl.splitId)!;
    const digital = !channel.startsWith("field");
    const waived = !!pr.waiver && w.settings.waivers[pr.waiver];
    const f = feeLines(bl.amount, w.settings, { waived, digital });
    const s = split(bl.amount, sp.pspPct);
    let receiptNo: string | undefined;
    if (!digital) {
      const ps = ix.psp[bl.pspId];
      receiptNo = `${ps.receiptSeries.prefix}-${String(ps.receiptSeries.next).padStart(5, "0")}`;
      ps.receiptSeries = { ...ps.receiptSeries, next: ps.receiptSeries.next + 1 };
    }
    const p: Payment = {
      id: id("p"), ref: digital ? `PSK_${(w.seq * 7919 + 13).toString(36).toUpperCase()}` : `FLD_${(w.seq * 104729).toString(36).toUpperCase()}`, billId: bl.id, premisesId: pr.id, pspId: bl.pspId, category: pr.category, wardId: pr.wardId,
      channel, at: iso(at), amount: bl.amount, eCharge: f.eCharge, providerFee: f.providerFee, pspShare: s.pspShare, agencyShare: s.agencyShare, splitPct: sp.pspPct, status: "verified", webhookHits: digital ? (chance(0.03) ? 2 : 1) : 0, receiptNo,
    };
    w.payments.push(p);
    w.bills[i] = { ...bl, status: "paid", paidAt: iso(at) };
    if (channel !== "estate_bulk") feed({ at: p.at, kind: "payment", text: `${pr.pid} paid ${f.total ? "₦" + Math.round(f.total / 100).toLocaleString() : ""} via ${channel.replace("_", " ")} · ${ward.name}`, wardId: pr.wardId, amount: bl.amount });
  }

  /* pickups: resolve runs whose window closes in this segment */
  for (let i = 0; i < w.runs.length; i++) {
    const r = w.runs[i];
    if (r.status !== "scheduled" || r.date !== ymd) continue;
    const end = D + r.window[1] * HOUR;
    if (!(end > a && end <= b)) continue;
    const q = ix.quality[r.pspId];
    const lic = ix.psp[r.pspId].licence.status;
    const x = rnd();
    const status = lic === "suspended" ? (x < 0.5 ? "missed" : "late") : x < q ? "on_time" : x < q + (1 - q) * 0.55 ? "late" : "missed";
    const served = status === "missed" ? 0 : Math.round(r.scheduled * (0.9 + rnd() * 0.1));
    const kgPer = { residential: 26, commercial: 42, market: 140, institutional: 60, industrial: 900 }[r.category];
    const weightKg = Math.round(served * kgPer * (0.8 + rnd() * 0.4));
    const rec = 0.12 + rnd() * 0.1, bio = 0.38 + rnd() * 0.12, nb = 0.2 + rnd() * 0.08;
    const confirmedAt = status === "missed" ? undefined : iso(status === "on_time" ? D + (r.window[0] + rnd() * (r.window[1] - r.window[0])) * HOUR : end + (0.4 + rnd() * 2) * HOUR);
    const disputed = served && chance(0.035) ? int(1, 2) : 0;
    w.runs[i] = {
      ...r, status, served, weightKg, confirmedAt, reasonCode: status === "late" ? pick(LATE_REASONS) : undefined,
      residentConfirmed: Math.round(served * (0.3 + rnd() * 0.35)), disputed,
      sep: { recyclable: Math.round(weightKg * rec), biodegradable: Math.round(weightKg * bio), nonBio: Math.round(weightKg * nb), disposable: Math.round(weightKg * (1 - rec - bio - nb)) },
    };
    const ward = ix.ward[r.wardId];
    const psp = ix.psp[r.pspId];
    if (status === "missed") {
      notify("OPS_OFFICER", `SLA breach: ${psp.name} missed ${CATEGORY_META[r.category].label.toLowerCase()} pickup in ${ward.name}`, "critical", `/pickups?ward=${r.wardId}`, end);
      feed({ at: iso(end), kind: "pickup", text: `Missed pickup · ${ward.name} · ${psp.name}`, wardId: r.wardId });
      if (chance(0.7)) complaint("missed_pickup", r.wardId, end + (1 + rnd() * 10) * HOUR, r.pspId, pick(["qr", "whatsapp", "call_centre", "ussd"] as const));
    } else feed({ at: confirmedAt!, kind: "pickup", text: `${psp.name} confirmed ${served}/${r.scheduled} premises · ${ward.name}${status === "late" ? " (late)" : ""}`, wardId: r.wardId });
    for (let k = 0; k < disputed; k++) {
      const prem = ix.premByWardCat.get(`${r.wardId}|${r.category}`) ?? [];
      if (!prem.length) break;
      const raised = (confirmedAt ? T(confirmedAt) : end) + (2 + rnd() * 30) * HOUR;
      const old = raised < Date.now() - 4 * DAY;
      w.disputes.push({
        id: id("d"), runId: r.id, premisesId: pick(prem).id, wardId: r.wardId, pspId: r.pspId, raisedAt: iso(raised), reason: pick(["Truck never came to my street", "Only part of the waste was taken", "Pickup confirmed but bins still full", "Wrong time — came after the window"]),
        status: old ? (chance(0.55) ? "upheld" : "rejected") : "open", ...(old ? { decidedBy: "st3", decidedAt: iso(raised + 2 * DAY), decision: "Reviewed driver GPS and resident photo" } : {}),
      });
    }
    // gate entry at nearest dump site (Phase 2 gate logging)
    if (served && end >= GATE_START.getTime()) {
      const leak = q < 0.84 ? 0.78 + rnd() * 0.1 : 0.93 + rnd() * 0.1;
      const site = w.sites.find((s) => s.id === ix.nearestSite[r.wardId])!;
      const v = (ix.vehiclesByPsp[r.pspId] ?? []).find((x) => x.id === r.vehicleId);
      const gAt = (confirmedAt ? T(confirmedAt) : end) + (0.8 + rnd() * 1.8) * HOUR;
      w.gateLogs.push({ id: id("g"), siteId: site.id, vehicleId: v?.id, plate: v?.plate ?? "UNREG", pspId: r.pspId, at: iso(gAt), load: r.category, weightT: +((weightKg / 1000) * leak).toFixed(2), gatekeeper: pick(site.gatekeepers) });
      feed({ at: iso(gAt), kind: "gate", text: `${site.name.split(",")[0]}: ${v?.plate ?? "vehicle"} in · ${((weightKg / 1000) * leak).toFixed(1)}t ${r.category}`, wardId: r.wardId });
    }
  }
  // occasional unregistered vehicle refused at gate
  if (a >= GATE_START.getTime() && chance(0.35 * frac)) {
    const site = pick(w.sites);
    w.gateLogs.push({ id: id("g"), siteId: site.id, plate: `${pick(["LSR", "KJA", "ABK", "OTA"])}-${int(100, 999)}XA`, at: iso(within()), load: "mixed", weightT: 0, gatekeeper: pick(site.gatekeepers), refused: "Vehicle not in registry — referred to Operations" });
  }

  /* complaints arriving (FR-090) */
  for (const wd of w.wards) {
    const live = isLive(wd.id, a);
    const al = ix.allocFor(wd.id, "residential", a);
    const q = al ? ix.quality[al.pspId] : 0.8;
    const lam = live ? 0.05 + (1 - q) * 0.35 : 0.012;
    if (!chance(lam * frac)) continue;
    const r = rnd();
    const type: ComplaintType = r < 0.3 ? "missed_pickup" : r < 0.5 ? "overflowing_bin" : r < 0.7 ? "illegal_dumping" : r < 0.8 ? "psp_conduct" : r < 0.92 ? "billing" : "other";
    const ch: ComplaintChannel = live ? pick(["qr", "qr", "whatsapp", "ussd", "web", "call_centre", "walk_in"] as const) : pick(["call_centre", "walk_in", "whatsapp"] as const);
    complaint(type, wd.id, within(Math.max(a, D + 6 * HOUR), Math.max(b, D + 6 * HOUR + 1)), al?.pspId, ch);
  }

  function complaint(type: ComplaintType, wardId: string, at: number, pspId: string | undefined, channel: ComplaintChannel) {
    const meta = COMPLAINT_META[type];
    const sla = w.settings.sla[type];
    const prem = ix.premByWardCat.get(`${wardId}|residential`) ?? [];
    const pr = channel === "qr" && prem.length ? pick(prem) : undefined;
    const anonymous = type === "illegal_dumping" && chance(0.4);
    const late = chance(0.1);
    const eta = at + (late ? sla * (1.2 + rnd() * 1.5) : sla * (0.15 + rnd() * 0.8)) * HOUR;
    const xy = pr?.xy ?? pointInWard(wardId, rnd);
    const c: Complaint = {
      id: id("c"), ref: `CMP-${format(new Date(at), "yyMM")}-${String(w.complaints.length + 1).padStart(5, "0")}`, type, channel, wardId, premisesId: pr?.id, xy, text: pick(COMPLAINT_TEXT[type]),
      at: iso(at), dept: meta.dept, status: "new", dueAt: iso(at + sla * HOUR), pspId: type === "missed_pickup" || type === "psp_conduct" ? pspId : undefined, anonymous, eta: iso(eta),
      history: [{ at: iso(at), by: "system", text: `Received via ${channel.replace("_", " ")}; routed to ${meta.dept}` }],
    };
    w.complaints.push(c);
    feed({ at: c.at, kind: "complaint", text: `New complaint ${c.ref}: ${meta.label} · ${ix.ward[wardId].name}`, wardId });
    if (type === "illegal_dumping" && chance(0.45)) openCase(wardId, at + (2 + rnd() * 20) * HOUR, "dumping", xy);
  }

  /* complaint progression to time b */
  for (let i = 0; i < w.complaints.length; i++) {
    const c = w.complaints[i];
    if (c.status === "closed" || !c.eta) continue;
    const at = T(c.at), eta = T(c.eta);
    let n = c;
    const owners = w.staff.filter((s) => s.dept === c.dept && s.status === "active" && (!s.lgaIds.length || s.lgaIds.includes(ix.ward[c.wardId].lgaId)));
    if (n.status === "new" && b >= at + 0.6 * HOUR) {
      const owner = owners.length ? owners[h01(c.id) * owners.length | 0] : undefined;
      n = { ...n, status: "assigned", ownerId: owner?.id, history: [...n.history, { at: iso(at + 0.6 * HOUR), by: "system", text: `Assigned to ${owner?.name ?? c.dept}` }] };
    }
    if (n.status === "assigned" && b >= at + (eta - at) * 0.4) n = { ...n, status: "in_progress", history: [...n.history, { at: iso(at + (eta - at) * 0.4), by: n.ownerId ?? "system", text: "Field visit scheduled" }] };
    if (!n.escalated && n.status !== "resolved" && b >= T(n.dueAt) && eta > T(n.dueAt)) {
      n = { ...n, escalated: true, history: [...n.history, { at: n.dueAt, by: "system", text: "SLA breached — escalated to supervisor" }] };
      if (o.live) notify(c.dept === "Sanitation" ? "SANITATION_OFFICER" : "OPS_DIRECTOR", `Complaint ${c.ref} breached its ${w.settings.sla[c.type]}h SLA`, "warning", `/complaints?id=${c.id}`, T(n.dueAt));
    }
    if (n.status === "in_progress" && b >= eta) n = { ...n, status: "resolved", resolvedAt: iso(eta), history: [...n.history, { at: iso(eta), by: n.ownerId ?? "system", text: "Resolved; closure confirmation sent to complainant" }] };
    if (n.status === "resolved" && b >= eta + 48 * HOUR) n = { ...n, status: "closed", closedConfirmed: h01(c.id + "x") < 0.82, history: [...n.history, { at: iso(eta + 48 * HOUR), by: "system", text: h01(c.id + "x") < 0.82 ? "Complainant confirmed closure" : "Auto-closed after 48h without response" }] };
    if (n !== c) w.complaints[i] = n;
  }

  /* enforcement incidents (FR-111) */
  if (chance(1.1 * frac)) {
    const officers = ix.staffByRole.ENFORCEMENT_OFFICER ?? [];
    const off = pick(officers);
    const wd = pick(w.wards.filter((x) => off.lgaIds.includes(x.lgaId)));
    openCase(wd.id, within(Math.max(a, D + 7 * HOUR), Math.max(b, D + 7 * HOUR + 1)), pick(OFFENCES).id, pointInWard(wd.id, rnd), off.id);
  }
  function openCase(wardId: string, at: number, offenceId: string, xy: [number, number], officerId?: string) {
    const off = OFFENCES.find((x) => x.id === offenceId)!;
    const officers = (ix.staffByRole.ENFORCEMENT_OFFICER ?? []).filter((s) => s.lgaIds.includes(ix.ward[wardId].lgaId));
    const oid = officerId ?? (officers[0] ?? ix.staffByRole.ENFORCEMENT_OFFICER[0]).id;
    const unknown = offenceId === "night_dumping" || chance(0.25);
    const prem = ix.premByWardCat.get(`${wardId}|commercial`) ?? ix.premByWardCat.get(`${wardId}|residential`) ?? [];
    const pr = !unknown && prem.length ? pick(prem) : undefined;
    const r = rnd();
    const outcome = unknown ? (r < 0.7 ? "dismissed" : "community_service") : r < 0.58 ? "paid" : r < 0.78 ? "community_service" : r < 0.9 ? "court" : "dismissed";
    const plan = [at + (2 + rnd() * 24) * HOUR, at + (1.5 + rnd() * 3) * DAY, at + (5 + rnd() * 8) * DAY, at + (9 + rnd() * 30) * DAY].map(iso);
    const c: EnfCase = {
      id: id("e"), no: `ENF/${format(new Date(at), "yyyy")}/${String(w.cases.length + 1).padStart(4, "0")}`, offence: off.label, wardId, xy, at: iso(at), officerId: oid,
      offender: unknown ? { unknown: true } : { unknown: false, name: pr?.name ?? `${pick(FIRST)} ${pick(LAST)}`, premisesId: pr?.id, phone: pr?.phone },
      evidence: int(1, 5), witnesses: int(0, 2), status: "reported", fine: off.fine, plan, planOutcome: outcome,
      history: [{ at: iso(at), by: oid, text: `Incident captured in officer app with GPS and ${int(1, 5)} photo(s)` }],
    };
    w.cases.push(c);
    feed({ at: c.at, kind: "case", text: `Enforcement: ${off.label} reported · ${ix.ward[wardId].name}`, wardId });
  }
  for (let i = 0; i < w.cases.length; i++) {
    const c = w.cases[i];
    if (c.status === "resolved" || !c.plan) continue;
    const [tv, tn, tr, tres] = c.plan.map(T);
    let n = c;
    const sup = ix.staffByRole.ENFORCEMENT_SUPERVISOR?.[0]?.id ?? "system";
    if (n.status === "reported" && b >= tv) n = { ...n, status: "verified", history: [...n.history, { at: iso(tv), by: sup, text: "Evidence reviewed and incident verified" }] };
    if (n.status === "verified" && b >= tn) {
      if (n.planOutcome === "dismissed" && n.offender.unknown) n = { ...n, status: "resolved", outcome: "dismissed", outcomeAt: iso(tn), history: [...n.history, { at: iso(tn), by: sup, text: "Offender not identified — dismissed; site cleared by agency" }] };
      else n = { ...n, status: "notice_issued", noticeNo: `NTC-${n.no.split("/").pop()}`, noticeAt: iso(tn), history: [...n.history, { at: iso(tn), by: sup, text: `Notice approved and served; fine ₦${(n.fine / 100).toLocaleString()} payable online` }] };
    }
    if (n.status === "notice_issued" && b >= tr) n = { ...n, status: "under_review", history: [...n.history, { at: iso(tr), by: n.officerId, text: "Response window elapsed — under review" }] };
    if (n.status === "under_review" && b >= tres) {
      const oc = n.planOutcome!;
      n = {
        ...n, status: "resolved", outcome: oc, outcomeAt: iso(tres),
        ...(oc === "paid" ? { finePaidAt: iso(tres) } : {}),
        ...(oc === "community_service" ? { communityService: { hours: pick([8, 16, 24]), signedOffBy: sup } } : {}),
        ...(oc === "court" ? { court: { court: pick(["Magistrate Court, Isabo", "Magistrate Court, Ota", "Mobile Court, Sagamu"]), date: iso(tres), result: "Convicted; fine imposed" } } : {}),
        history: [...n.history, { at: iso(tres), by: sup, text: oc === "paid" ? "Fine paid online — receipt cleared the case" : oc === "community_service" ? "Community service completed and signed off" : oc === "court" ? "Court outcome recorded" : "Dismissed after review" }],
      };
    }
    if (n !== c) w.cases[i] = n;
  }

  /* 10:00 on alternate working days — PSP settlement run (FR-055) */
  if (crossed(10) && working) {
    const dayNo = Math.floor(D / DAY);
    if (dayNo % w.settings.settlementEveryDays === 0) settle(D + 10 * HOUR);
  }
  function settle(at: number) {
    const cutoff = startOfDay(new Date(at)).getTime();
    const byPsp = new Map<string, number[]>();
    w.payments.forEach((p, i) => {
      if (p.settlementId || p.status !== "verified" || p.channel.startsWith("field") || T(p.at) >= cutoff) return;
      (byPsp.get(p.pspId) ?? byPsp.set(p.pspId, []).get(p.pspId)!).push(i);
    });
    byPsp.forEach((idxs, pspId) => {
      const sid = id("s");
      let amount = 0, from = Infinity;
      idxs.forEach((i) => {
        amount += w.payments[i].pspShare;
        from = Math.min(from, T(w.payments[i].at));
        w.payments[i] = { ...w.payments[i], settlementId: sid };
      });
      w.settlements.push({ id: sid, no: `STL-${format(new Date(at), "yyMMdd")}-${pspId.slice(3)}`, pspId, date: iso(at), periodFrom: iso(from), periodTo: iso(cutoff - 1), amount, count: idxs.length, status: "paid", paidAt: iso(at + 0.5 * HOUR) });
    });
    if (byPsp.size) feed({ at: iso(at), kind: "settlement", text: `Settlement run: ${byPsp.size} PSPs paid automatically` });
  }

  /* Friday 16:00 — field collection batches uploaded (FR-067) */
  if (crossed(16) && day.getDay() === 5) {
    const byPsp = new Map<string, number[]>();
    w.payments.forEach((p, i) => {
      if (!p.channel.startsWith("field") || p.batchId) return;
      (byPsp.get(p.pspId) ?? byPsp.set(p.pspId, []).get(p.pspId)!).push(i);
    });
    byPsp.forEach((idxs, pspId) => {
      const bid = id("fb");
      const lines: FieldBatch["lines"] = idxs.map((i) => {
        const p = w.payments[i];
        w.payments[i] = { ...p, batchId: bid };
        return { receiptNo: p.receiptNo!, premisesId: p.premisesId, pid: ix.prem[p.premisesId].pid, amount: p.amount, ok: true };
      });
      const exc = chance(0.3) ? int(1, 2) : 0;
      for (let k = 0; k < exc; k++) lines.push({ receiptNo: `${ix.psp[pspId].receiptSeries.prefix}-${String(int(1, 400)).padStart(5, "0")}`, pid: `OG-UNKNOWN-${int(100, 999)}`, amount: pick([200000, 400000, 1000000]), ok: false, issue: pick(["No open bill for property ID", "Receipt number already used", "Amount does not match bill"]) });
      const agencyDue = idxs.reduce((s, i) => s + w.payments[i].agencyShare, 0);
      const q = ix.quality[pspId];
      const up = D + 16 * HOUR;
      const slow = h01(pspId + "r") < 0.3;
      const remitDays = slow ? 6 + rnd() * 12 : q > 0.86 ? 1 + rnd() * 2 : 2 + rnd() * 4;
      w.batches.push({ id: bid, no: `FB-${format(day, "yyMMdd")}-${pspId.slice(3)}`, pspId, uploadedAt: iso(up), lines, status: exc ? "exceptions" : "pending", agencyDue, remitDueAt: iso(addDays(new Date(up), w.settings.remitWindowDays + 2).getTime()), remitEta: iso(up + remitDays * DAY) });
    });
  }
  // batches: approve next working day, remit on plan, flag overdue → block (FR-068/069)
  if (crossed(11) && working) {
    for (let i = 0; i < w.batches.length; i++) {
      const bt = w.batches[i];
      if (bt.status === "pending" && T(bt.uploadedAt) < D) w.batches[i] = { ...bt, status: "approved", approvedBy: "st8", approvedAt: iso(D + 11 * HOUR) };
      if (bt.status === "exceptions" && T(bt.uploadedAt) < D - 2 * DAY && chance(0.5)) w.batches[i] = { ...bt, status: "approved", approvedBy: "st8", approvedAt: iso(D + 11 * HOUR), lines: bt.lines.filter((l) => l.ok) };
    }
  }
  for (let i = 0; i < w.batches.length; i++) {
    const bt = w.batches[i];
    if (!bt.remittedAt && bt.remitEta && T(bt.remitEta) <= b && T(bt.remitEta) >= a - DAY) w.batches[i] = { ...bt, remittedAt: bt.remitEta };
  }
  if (crossed(8)) {
    const overdueBy = new Map<string, number>();
    w.batches.forEach((bt) => !bt.remittedAt && T(bt.remitDueAt) < D && overdueBy.set(bt.pspId, (overdueBy.get(bt.pspId) ?? 0) + 1));
    for (const p of w.psps) {
      const n = overdueBy.get(p.id) ?? 0;
      if (n >= w.settings.remitBlockAfter && !p.remittanceBlocked) {
        p.remittanceBlocked = true;
        notify("FINANCE_OFFICER", `${p.name}: ${n} field remittances overdue — next field batch blocked until Finance clears`, "critical", `/finance?tab=field`, D + 8 * HOUR);
        w.audit.unshift({ id: id("l"), at: iso(D + 8 * HOUR), by: "system", action: "blocked field batches", entity: "psp", entityId: p.id, detail: `${n} overdue remittances` });
      } else if (n === 0 && p.remittanceBlocked && chance(0.3)) p.remittanceBlocked = false;
    }
  }
}

/** Generate the full starting dataset (history from 1 Jul 2026 to `now`). */
export function generateWorld(now: Date): World {
  const w = buildWorld(now);
  const rnd = mulberry32(777);
  advance(w, now.getTime(), { rnd });
  // scenario: one PSP with repeated overdue field remittances → blocked (FR-069)
  const chronic = w.batches.filter((b) => b.pspId === "psp02").slice(-3);
  chronic.forEach((b) => {
    const i = w.batches.indexOf(b);
    w.batches[i] = { ...b, remittedAt: undefined, remitEta: iso(now.getTime() + 30 * DAY), status: "approved", approvedBy: "st8", approvedAt: b.approvedAt ?? iso(T(b.uploadedAt) + DAY) };
  });
  const p2 = w.psps.find((p) => p.id === "psp02");
  if (p2 && chronic.length >= 2) {
    p2.remittanceBlocked = true;
    w.notifications.push({ id: `n${w.seq++}`, at: iso(now.getTime() - 5 * HOUR), to: "FINANCE_OFFICER", text: `${p2.name}: ${chronic.length} field remittances overdue — next field batch blocked until Finance clears`, tone: "critical", href: "/finance?tab=field" });
  }
  // scenario: a reassignment request raised by Operations, awaiting the Director's override
  const reqAlloc = w.allocations.find((a) => a.wardId === "ifo-05" && a.category === "residential" && !a.to);
  const alt = reqAlloc && w.psps.find((p) => p.lgaBase === "ota" && p.id !== reqAlloc.pspId && p.licence.status === "active");
  if (reqAlloc && alt) w.requests.push({ id: "rq1", wardId: "ifo-05", category: "residential", fromPspId: reqAlloc.pspId, toPspId: alt.id, reason: "Repeated missed pickups; incumbent fleet below capacity for the ward", requestedBy: "st3", requestedAt: iso(now.getTime() - 26 * HOUR), status: "pending" });
  seedPortal(w, now.getTime());
  ensureDemoRun(w, now.getTime());
  // seed audit trail with representative writes
  const A = (at: number, by: string, action: string, entity: string, entityId: string, detail?: string, before?: string, after?: string) => w.audit.push({ id: `l${w.seq++}`, at: iso(at), by, action, entity, entityId, detail, before, after });
  const n = now.getTime();
  A(n - 2 * DAY, "st6", "proposed tariff change", "tariff", "tf6", "Market ₦3,000 → ₦3,500 / stall", "₦3,000", "₦3,500");
  A(n - 1 * DAY, "st8", "approved tariff change (1 of 2)", "tariff", "tf6", "Market tariff");
  A(n - 4 * DAY, "st7", "proposed split change", "split", "sp6", "Commercial PSP share 80% → 78%", "80%", "78%");
  A(T("2026-08-01T09:12:00+01:00"), "st2", "reassigned ward", "allocation", "abn-04", "Abeokuta North ward 04 residential", "previous PSP", "new PSP");
  A(n - 3 * DAY, w.psps[16].contact, "submitted licence renewal", "psp", w.psps[16].id, w.psps[16].name);
  A(n - 1 * DAY, "st3", "verified registration checklist", "psp", w.psps[w.psps.length - 1].id, w.psps[w.psps.length - 1].name);
  w.audit.sort((x, y) => (x.at < y.at ? 1 : -1));
  w.notifications.sort((x, y) => (x.at < y.at ? 1 : -1));
  w.notifications = w.notifications.slice(0, 40).map((x, i) => ({ ...x, read: i > 7 }));
  return w;
}

/* ── Partner portal seed (FR-003) ─────────────────────────────────────
   Company accounts for PSPs, vendors, parent entities, industries and dump-site gates, plus one pending
   self-registration of each kind so the approval queues have something in them. Deterministic, so it can
   also backfill a saved world from an older version. */
export function seedPortal(w: World, now: number) {
  if (w.accounts?.length) return;
  w.accounts = [];
  w.notices ??= [];
  const at0 = iso(now - 120 * DAY);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 14) || "org";
  const mail = (name: string, org: string) => `${name.replace(/^(Mr|Mrs|Alhaji|Alhaja|Chief|Dr)\s+/, "").toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@${slug(org)}.example.com`;
  const ph = (k: string) => `080${2 + Math.floor(h01(k + "a") * 8)}${String(1000000 + Math.floor(h01(k + "b") * 8999999))}`;
  const who = (k: string) => `${FIRST[Math.floor(h01(k + "f") * FIRST.length)]} ${LAST[Math.floor(h01(k + "l") * LAST.length)]}`;
  const add = (a: Omit<Account, "id" | "status" | "addedAt">, at = at0) => w.accounts.push({ id: `ac${w.accounts.length + 1}`, status: "active", addedAt: at, ...a });

  for (const p of w.psps) {
    if (p.licence.status === "rejected") continue;
    add({ kind: "psp", orgId: p.id, name: p.contact, email: mail(p.contact, p.name), phone: p.phone, role: "admin" }, p.joinedAt);
    if (p.licence.status === "pending") continue;
    add({ kind: "psp", orgId: p.id, name: who(p.id + "ops"), email: mail(who(p.id + "ops"), p.name), phone: ph(p.id + "ops"), role: "member" }, p.joinedAt);
    w.vehicles.filter((v) => v.pspId === p.id).slice(0, 2).forEach((v) => add({ kind: "psp", orgId: p.id, name: v.driver, email: mail(v.driver, p.name), phone: ph(v.id), role: "driver" }, p.joinedAt));
  }
  for (const v of w.vendors) {
    const n = v.pspId ? w.psps.find((p) => p.id === v.pspId)?.contact ?? who(v.id) : who(v.id);
    add({ kind: "vendor", orgId: v.id, name: n, email: mail(n, v.name), phone: v.phone, role: "admin" });
  }
  for (const pa of w.parents) add({ kind: "parent", orgId: pa.id, name: pa.manager, email: mail(pa.manager, pa.name), phone: pa.phone, role: "admin" });
  for (const i of w.industries) add({ kind: "industry", orgId: i.id, name: i.contact, email: mail(i.contact, i.name), phone: ph(i.id), role: "admin" });
  for (const st of w.sites) st.gatekeepers.forEach((g, k) => add({ kind: "site", orgId: st.id, name: g, email: mail(g, "ogwama gate"), phone: ph(st.id + k), role: k === 0 ? "admin" : "gatekeeper" }));

  // pending self-registrations
  const nowIso = iso(now - 2 * DAY);
  if (!w.vendors.some((v) => v.licence.status === "pending")) {
    const id = `vn${w.vendors.length + 1}`;
    w.vendors.push({
      id, code: `VND-${String(w.vendors.length + 1).padStart(3, "0")}`, name: "Ijebu Recyclers Cooperative", materials: ["PET", "Cartons"], phone: ph(id),
      email: "admin@ijeburecyclers.example.com", address: "12 Folagbade Street, Ijebu-Ode", licence: { no: "—", status: "pending", expiresAt: iso(now + 365 * DAY) }, licenceFee: 15000000,
      docs: PSP_DOCS.slice(0, 4).map((d) => ({ type: d.type, label: d.label, uploadedAt: nowIso, status: "pending" as const })), application: { kind: "new", submittedAt: nowIso },
    });
    add({ kind: "vendor", orgId: id, name: "Adebayo Onasanya", email: "adebayo.onasanya@ijeburecyclers.example.com", phone: ph(id + "x"), role: "admin" }, nowIso);
  }
  if (!w.industries.some((i) => i.status === "pending")) {
    const ward = w.wards.find((x) => x.lgaId === "sag" && x.no === 3) ?? w.wards[0];
    const id = `in${w.industries.length + 1}`;
    w.industries.push({ id, name: "Ogijo Glassworks Ltd", sector: "Glass & containers", wardId: ward.id, premisesId: "", pspId: "", vendorIds: [], monthlyRecyclableKg: 3800, contact: "Funmilayo Bakare", email: "ehs@ogijoglass.example.com", phone: ph(id), address: `Plot 7, Ogijo Industrial Layout, ${ward.name}`, status: "pending", appliedAt: iso(now - 1 * DAY) });
    add({ kind: "industry", orgId: id, name: "Funmilayo Bakare", email: "ehs@ogijoglass.example.com", phone: ph(id), role: "admin" }, iso(now - 1 * DAY));
  }
  if (!w.parents.some((x) => x.status === "pending")) {
    const ward = w.wards.find((x) => x.lgaId === "obo" && x.no === 2) ?? w.wards[1];
    const id = `pa${w.parents.length + 1}`;
    w.parents.push({ id, type: "estate", name: "Peace Garden Estate, Mowe", wardId: ward.id, manager: "Olumide Fashola", phone: ph(id), email: "chairman@peacegarden.example.com", bulkPay: true, status: "pending", appliedAt: iso(now - 3 * DAY) });
    add({ kind: "parent", orgId: id, name: "Olumide Fashola", email: "chairman@peacegarden.example.com", phone: ph(id), role: "admin" }, iso(now - 3 * DAY));
  }
  // one resident notice per bulk-pay estate so the history isn't empty
  w.parents.filter((x) => x.bulkPay && x.status !== "pending").slice(0, 6).forEach((x, k) => {
    const kids = w.premises.filter((p) => p.parentId === x.id).length;
    w.notices.push({ id: `nt${k + 1}`, parentId: x.id, at: iso(now - (3 + k * 2) * DAY), by: x.manager, title: "Pickup day reminder", text: "Bins out by 7am on pickup days. Pay this month's bill through the estate before the 15th.", channels: ["sms", "whatsapp"], reach: kids });
  });
}

/** Demo: the showcase PSP runs one afternoon round, so its driver always has an open
 *  run to confirm in the portal (morning rounds are auto-confirmed by the simulator before the demo starts). */
export function ensureDemoRun(w: World, now: number): boolean {
  const live = (wardId: string) => { const lf = w.wards.find((x) => x.id === wardId)?.liveFrom; return !!lf && T(lf) <= now; };
  const ok = (a: Allocation, c: Category) => a.pspId === "psp01" && !a.to && a.category === c && live(a.wardId) && w.premises.some((p) => p.wardId === a.wardId && p.category === c);
  let ix = w.allocations.findIndex((a) => ok(a, "commercial"));
  if (ix < 0) ix = w.allocations.findLastIndex((a) => ok(a, "residential"));
  if (ix < 0) return false;
  let changed = false;
  let al = w.allocations[ix];
  if (al.window[0] < 12) {
    al = { ...al, window: [12, 19], days: [1, 2, 3, 4, 5, 6] };
    w.allocations[ix] = al;
    changed = true;
  }
  const ymd = format(new Date(now), "yyyy-MM-dd");
  if (new Date(now).getDay() === 0 || w.runs.some((r) => r.pspId === al.pspId && r.date === ymd && r.wardId === al.wardId && r.category === al.category && r.window[0] >= 12)) return changed;
  const scheduled = w.premises.filter((p) => p.wardId === al.wardId && p.category === al.category && p.status !== "inactive" && p.status !== "duplicate_review").length;
  const v = w.vehicles.find((x) => x.pspId === al.pspId);
  w.runs.push({ id: `r${w.seq++}demo`, wardId: al.wardId, pspId: al.pspId, category: al.category, date: ymd, window: al.window, status: "scheduled", scheduled, served: 0, residentConfirmed: 0, disputed: 0, weightKg: 0, sep: { recyclable: 0, biodegradable: 0, nonBio: 0, disposable: 0 }, vehicleId: v?.id ?? "" });
  return true;
}

export { M_PER_UNIT };
