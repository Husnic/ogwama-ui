import type { CaseStatus, Category, Channel, ComplaintChannel, ComplaintStatus, ComplaintType, Dept, LicenceStatus, ParentType, PremisesStatus, Role, RunStatus } from "./types";

export type Tone = "neutral" | "info" | "brand" | "good" | "warning" | "critical";

export const ROLE_META: Record<Role, { label: string; short: string; dept: Dept; blurb: string; wardLimited?: boolean }> = {
  EXECUTIVE: { label: "Director-General (Executive)", short: "Executive", dept: "Executive", blurb: "State-wide oversight" },
  OPS_DIRECTOR: { label: "Director, Operations", short: "Ops Director", dept: "Operations", blurb: "Approves PSPs & overrides" },
  OPS_OFFICER: { label: "Operations Officer", short: "Ops Officer", dept: "Operations", blurb: "Verifies PSPs, allocates wards" },
  FINANCE_OFFICER: { label: "Finance Officer", short: "Finance Officer", dept: "Finance", blurb: "Settlement & reconciliation" },
  FINANCE_APPROVER: { label: "Finance Approver", short: "Finance Approver", dept: "Finance", blurb: "Tariffs, splits, refunds" },
  COMMERCIAL_OFFICER: { label: "Commercial Officer", short: "Commercial", dept: "Commercial", blurb: "Industries & vendors" },
  SANITATION_OFFICER: { label: "Sanitation Officer", short: "Sanitation", dept: "Sanitation", blurb: "Enumeration & residents", wardLimited: true },
  ENFORCEMENT_OFFICER: { label: "Enforcement Officer", short: "Enforcement", dept: "Enforcement", blurb: "Incidents & notices", wardLimited: true },
  ENFORCEMENT_SUPERVISOR: { label: "Enforcement Supervisor", short: "Enf. Supervisor", dept: "Enforcement", blurb: "Approves notices & closure" },
  RECYCLING_OFFICER: { label: "Recycling Officer", short: "Recycling", dept: "Recycling", blurb: "Centres & recyclables" },
  PLANNING_ANALYST: { label: "Planning & Statistics Analyst", short: "PRS Analyst", dept: "Planning", blurb: "Reports & exports" },
  SUPER_ADMIN: { label: "Super Admin", short: "Super Admin", dept: "Admin", blurb: "Users, config, audit" },
};
export const ROLES = Object.keys(ROLE_META) as Role[];

export const CATEGORIES: Category[] = ["residential", "commercial", "market", "institutional", "industrial"];
export const CATEGORY_META: Record<Category, { label: string; short: string; color: string; cycle: string }> = {
  residential: { label: "Residential", short: "Res.", color: "#159a3a", cycle: "monthly" },
  commercial: { label: "Commercial", short: "Com.", color: "#ef6a10", cycle: "monthly" },
  market: { label: "Market", short: "Mkt.", color: "#d9a900", cycle: "monthly" },
  institutional: { label: "Institutional", short: "Inst.", color: "#3b6fd8", cycle: "monthly" },
  industrial: { label: "Industrial", short: "Ind.", color: "#8a5aa6", cycle: "monthly" },
};

/** Opening tariffs (₦/month) and splits (PSP %) — proposals; agency to confirm (Part 5). */
export const OPENING_TARIFF: Record<Category, number> = { residential: 2000, commercial: 10000, market: 3000, institutional: 15000, industrial: 150000 };
export const OPENING_SPLIT: Record<Category, number> = { residential: 80, commercial: 80, market: 80, institutional: 75, industrial: 60 };

export const CHANNEL_META: Record<Channel, { label: string; digital: boolean }> = {
  card: { label: "Card", digital: true },
  transfer: { label: "Bank transfer", digital: true },
  ussd: { label: "USSD", digital: true },
  mobile_money: { label: "Mobile money", digital: true },
  estate_bulk: { label: "Estate / CDC bulk", digital: true },
  field_cash: { label: "Field cash", digital: false },
  field_pos: { label: "Field POS", digital: false },
};

export const COMPLAINT_META: Record<ComplaintType, { label: string; dept: Dept; sla: number }> = {
  missed_pickup: { label: "Missed pickup", dept: "Sanitation", sla: 24 },
  overflowing_bin: { label: "Overflowing bin", dept: "Operations", sla: 48 },
  illegal_dumping: { label: "Illegal dumping", dept: "Enforcement", sla: 72 },
  psp_conduct: { label: "PSP conduct", dept: "Operations", sla: 72 },
  billing: { label: "Billing", dept: "Finance", sla: 48 },
  other: { label: "Other", dept: "Sanitation", sla: 96 },
};
export const COMPLAINT_CHANNEL: Record<ComplaintChannel, string> = { qr: "QR page", web: "Web / app", ussd: "USSD *347*88#", whatsapp: "WhatsApp", call_centre: "Call centre", walk_in: "Walk-in" };
export const COMPLAINT_STATUS: Record<ComplaintStatus, { label: string; tone: Tone }> = {
  new: { label: "New", tone: "info" },
  assigned: { label: "Assigned", tone: "brand" },
  in_progress: { label: "In progress", tone: "warning" },
  resolved: { label: "Resolved", tone: "good" },
  closed: { label: "Closed", tone: "neutral" },
};

export const RUN_STATUS: Record<RunStatus, { label: string; tone: Tone }> = {
  scheduled: { label: "Scheduled", tone: "info" },
  on_time: { label: "On time", tone: "good" },
  late: { label: "Late (reason)", tone: "warning" },
  missed: { label: "Missed · SLA breach", tone: "critical" },
};
export const LATE_REASONS = ["Vehicle breakdown", "Road blocked / flooding", "Access gate locked", "Fuel shortage", "Diverted to emergency clean-up"];

export const LICENCE_META: Record<LicenceStatus, { label: string; tone: Tone }> = {
  pending: { label: "Pending review", tone: "info" },
  active: { label: "Active", tone: "good" },
  expiring: { label: "Expiring soon", tone: "warning" },
  grace: { label: "Expired · grace", tone: "critical" },
  suspended: { label: "Suspended", tone: "critical" },
  rejected: { label: "Rejected", tone: "neutral" },
};
export const PREMISES_STATUS: Record<PremisesStatus, { label: string; tone: Tone; color: string }> = {
  verified: { label: "Verified", tone: "good", color: "#159a3a" },
  unverified: { label: "Unverified", tone: "warning", color: "#d9a900" },
  duplicate_review: { label: "Duplicate review", tone: "critical", color: "#d0452f" },
  inactive: { label: "Inactive", tone: "neutral", color: "#97a097" },
};
export const PARENT_META: Record<ParentType, string> = { estate: "Estate", cdc: "CDC", market: "Market association", industrial_estate: "Industrial estate" };

export const CASE_STATUS: Record<CaseStatus, { label: string; tone: Tone }> = {
  reported: { label: "Reported", tone: "info" },
  verified: { label: "Verified", tone: "brand" },
  notice_issued: { label: "Notice issued", tone: "warning" },
  under_review: { label: "Under review", tone: "warning" },
  resolved: { label: "Resolved", tone: "good" },
};
export const CASE_FLOW: CaseStatus[] = ["reported", "verified", "notice_issued", "under_review", "resolved"];
export const OUTCOME_META = { paid: "Fine paid", community_service: "Community service", court: "Court referral", dismissed: "Dismissed" } as const;
export const OFFENCES: { id: string; label: string; fine: number }[] = [
  { id: "dumping", label: "Indiscriminate dumping", fine: 2500000 },
  { id: "night_dumping", label: "Night / highway dumping", fine: 5000000 },
  { id: "burning", label: "Open burning of waste", fine: 2000000 },
  { id: "unlicensed", label: "Unlicensed waste collection", fine: 10000000 },
  { id: "obstruction", label: "Obstruction of officers", fine: 1500000 },
  { id: "unpaid", label: "Persistent non-payment for service", fine: 1000000 },
];

export const SEPARATION = [
  { key: "recyclable", label: "Recyclable", color: "#3b6fd8" },
  { key: "biodegradable", label: "Biodegradable", color: "#159a3a" },
  { key: "nonBio", label: "Non-biodegradable", color: "#ef6a10" },
  { key: "disposable", label: "Disposable", color: "#97a097" },
] as const;

export const PSP_DOCS = [
  { type: "cac", label: "CAC certificate" },
  { type: "procurement", label: "Procurement registration" },
  { type: "tax", label: "Tax clearance (TCC)" },
  { type: "vehicles", label: "Proof of vehicle ownership" },
  { type: "insurance", label: "Fleet insurance" },
  { type: "hse", label: "HSE / PPE policy" },
];
export const PSP_CHECKLIST = ["Documents complete and legible", "CAC & TCC verified (INT-04)", "Vehicles inspected and tagged", "Depot / yard visited", "Settlement account verified", "No outstanding remittance or sanction"];

/** Chart & map palettes — logo-derived, colourblind-checked in fixed order. */
export const SERIES = ["#f0b000", "#159a3a", "#3b6fd8", "#ef6a10", "#8a5aa6", "#0a9c8c", "#d42f1f"];
export const SEQ = ["#eef2ea", "#d5ecd9", "#b0dcba", "#83c896", "#55b072", "#2c9651", "#167a37", "#0c5c27"];
/** red (low) → amber → green (high): performance %, where higher is better */
export const SEQ_RAG = ["#f4eee4", "#c62f22", "#e4580b", "#f29a1a", "#f2c40f", "#b3cc3a", "#5fae45", "#1e8a3a"];
/** cream → yellow → green: amounts (more is better) */
export const SEQ_SUN = ["#f8f2e0", "#fcebab", "#f8d64e", "#f0c21a", "#bcc52f", "#6fae3c", "#2e9444", "#17722f"];
export const SEQ_WARM = ["#f6f1e8", "#fdeed5", "#fcd9a8", "#f9bd76", "#f59a48", "#ec7624", "#cf5a10", "#a1420a"];
/** 14 well-separated hues for PSP allocation colouring. */
export const PSP_PALETTE = ["#159a3a", "#ef6a10", "#3b6fd8", "#d9a900", "#8a5aa6", "#0a9c8c", "#d0452f", "#6b8e23", "#c2185b", "#5d6fa8", "#b8860b", "#2e8b8b", "#a0522d", "#7b68ee"];
