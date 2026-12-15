/* Domain model — mirrors §3.5 Core Data Entities of the requirements.
   Money is integer kobo everywhere (NFR-14). Timestamps are ISO strings (Africa/Lagos). */

export type Category = "residential" | "commercial" | "market" | "institutional" | "industrial";
export type Role =
  | "SUPER_ADMIN"
  | "EXECUTIVE"
  | "OPS_OFFICER"
  | "OPS_DIRECTOR"
  | "COMMERCIAL_OFFICER"
  | "PLANNING_ANALYST"
  | "SANITATION_OFFICER"
  | "RECYCLING_OFFICER"
  | "ENFORCEMENT_OFFICER"
  | "ENFORCEMENT_SUPERVISOR"
  | "FINANCE_OFFICER"
  | "FINANCE_APPROVER";
export type Dept = "Executive" | "Operations" | "Commercial" | "Planning" | "Sanitation" | "Recycling" | "Enforcement" | "Finance" | "Admin";

export interface Lga {
  id: string;
  name: string;
}
export interface Ward {
  id: string;
  lgaId: string;
  no: number;
  name: string;
  code: string; // e.g. ABS-03
  /** date the ward went live on the digital channel (null = not yet digitized) */
  liveFrom: string | null;
  pilot?: boolean;
  /** estimated premises in the ward (for enumeration progress) */
  estPremises: number;
}

export interface Staff {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  dept: Dept;
  /** ward-limited roles (sanitation, enforcement) work in these LGAs */
  lgaIds: string[];
  status: "active" | "suspended";
  trained: boolean;
}

export type LicenceStatus = "pending" | "active" | "expiring" | "grace" | "suspended" | "rejected";
export interface Doc {
  type: string;
  label: string;
  uploadedAt: string;
  status: "verified" | "pending" | "rejected" | "missing";
}
export interface Psp {
  id: string;
  code: string;
  name: string;
  cac: string;
  tin: string;
  contact: string;
  phone: string;
  email: string;
  address: string;
  lgaBase: string;
  categories: Category[];
  licence: { no: string; status: LicenceStatus; issuedAt: string; expiresAt: string; fee: number; paidAt?: string };
  bank: { name: string; account: string; subaccount: string };
  /** configurable premises capacity for gap alerts (FR-033) */
  capacity: number;
  receiptSeries: { prefix: string; from: number; to: number; next: number };
  vendorLicence?: { no: string; status: LicenceStatus; expiresAt: string };
  docs: Doc[];
  joinedAt: string;
  /** registration / renewal workflow (FR-010–FR-014) */
  application?: PspApplication;
  remittanceBlocked?: boolean;
}
export interface PspApplication {
  kind: "new" | "renewal";
  submittedAt: string;
  submittedBy: string; // company user
  checklist: Record<string, boolean>;
  verifiedBy?: string;
  verifiedAt?: string;
  decision?: "approved" | "rejected";
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
}

export interface Vehicle {
  id: string;
  pspId: string;
  plate: string;
  type: "Compactor" | "Tipper" | "Open truck" | "Roll-on/off" | "Tricycle";
  capacityT: number;
  chassis: string;
  inspection: "passed" | "due" | "failed";
  inspectedAt: string;
  driver: string;
  tag: string; // QR/RFID gate tag
}

export interface Allocation {
  id: string;
  wardId: string;
  category: Category;
  pspId: string;
  from: string;
  to?: string;
  by: string;
  reason?: string;
  override?: { reason: string; approvedBy: string };
  /** published pickup schedule (FR-070): weekdays 0=Sun…6=Sat and window hours */
  days: number[];
  window: [number, number];
}

export type ParentType = "estate" | "cdc" | "market" | "industrial_estate";
export interface Parent {
  id: string;
  type: ParentType;
  name: string;
  wardId: string;
  manager: string;
  phone: string;
  bank?: string;
  bulkPay: boolean;
  email?: string;
  /** self-registered via the partner portal → awaits Operations approval */
  status?: "pending" | "active" | "rejected";
  appliedAt?: string;
  decidedBy?: string;
  reason?: string;
}

export type PremisesStatus = "verified" | "unverified" | "duplicate_review" | "inactive";
/** Property owner / landlord. Bills go to the occupant by default; the owner is the fallback
 *  contact for arrears and enforcement (absentee landlords, multi-tenant compounds). */
export interface Owner {
  name: string;
  phone: string;
  email?: string;
  /** owner lives / trades at the premises */
  occupies: boolean;
  /** who receives bills and reminders */
  billTo: "occupant" | "owner";
}

export interface Premises {
  id: string;
  pid: string; // property ID printed on sticker, never reused
  wardId: string;
  category: Category;
  name: string; // occupant / business
  address: string;
  postcode: string;
  xy: [number, number]; // map coordinates
  gps: [number, number]; // lat, lon
  occupants: number;
  parentId?: string;
  /** date the current parent link started (FR-043: one parent at a time, dated) */
  parentSince?: string;
  status: PremisesStatus;
  enumeratedAt: string;
  enumeratedBy: string;
  verifiedAt?: string;
  sticker?: { batch: string; issuedAt: string; status: "active" | "replaced" | "lost"; replacements?: { at: string; reason: string }[] };
  /** occupant / billing phone */
  phone: string;
  owner: Owner;
  waiver?: "low_income" | "public_institution";
  duplicateOf?: string;
  /** households / shops / stalls billed at this premises */
  units: number;
  /** pays by field collection (digital-gap area, FR-065) */
  field?: boolean;
}

export type BillStatus = "open" | "paid" | "overdue";
export interface Bill {
  id: string;
  premisesId: string;
  period: string; // yyyy-MM
  amount: number; // kobo
  issuedAt: string;
  dueAt: string;
  status: BillStatus;
  paidAt?: string;
  tariffId: string;
  splitId: string;
  pspId: string;
}

export type Channel = "card" | "transfer" | "ussd" | "mobile_money" | "field_cash" | "field_pos" | "estate_bulk";
export interface Payment {
  id: string;
  ref: string; // provider reference
  billId?: string;
  premisesId: string;
  pspId: string;
  category: Category;
  wardId: string;
  channel: Channel;
  at: string;
  amount: number; // bill amount paid (kobo)
  eCharge: number; // e-service charge (kobo)
  providerFee: number; // passed to payer (kobo)
  pspShare: number;
  agencyShare: number;
  splitPct: number; // PSP %
  status: "verified" | "reversed";
  webhookHits: number;
  settlementId?: string;
  batchId?: string; // field batch
  receiptNo?: string;
}

export interface Settlement {
  id: string;
  no: string;
  pspId: string;
  date: string; // payout date
  periodFrom: string;
  periodTo: string;
  amount: number;
  count: number;
  status: "scheduled" | "paid";
  paidAt?: string;
}

export interface FieldBatch {
  id: string;
  no: string;
  pspId: string;
  uploadedAt: string;
  lines: { receiptNo: string; premisesId?: string; pid: string; amount: number; ok: boolean; issue?: string }[];
  status: "pending" | "approved" | "exceptions";
  agencyDue: number;
  remitDueAt: string;
  remittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  /** simulator plan */
  remitEta?: string;
}

export interface ReconException {
  id: string;
  date: string;
  kind: "missing_webhook" | "amount_mismatch" | "bank_credit_missing" | "duplicate_webhook" | "unsettled" | "unallocated_bulk";
  ref: string;
  amount: number;
  ownerId: string;
  dueAt: string;
  status: "open" | "resolved";
  note?: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  amount: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
  decidedBy?: string;
  decidedAt?: string;
}

export type RunStatus = "scheduled" | "on_time" | "late" | "missed";
export interface PickupRun {
  id: string;
  wardId: string;
  pspId: string;
  category: Category;
  date: string; // yyyy-MM-dd
  window: [number, number]; // hours
  status: RunStatus;
  confirmedAt?: string;
  reasonCode?: string;
  scheduled: number; // premises scheduled
  served: number;
  residentConfirmed: number;
  disputed: number;
  weightKg: number;
  sep: { recyclable: number; biodegradable: number; nonBio: number; disposable: number }; // kg
  vehicleId: string;
}

export interface Dispute {
  id: string;
  runId: string;
  premisesId: string;
  wardId: string;
  pspId: string;
  raisedAt: string;
  reason: string;
  status: "open" | "upheld" | "rejected";
  decidedBy?: string;
  decidedAt?: string;
  decision?: string;
  /** PSP's evidence / response from the partner portal (FR-074) */
  pspEvidence?: { at: string; by: string; text: string };
}

export type ComplaintType = "missed_pickup" | "overflowing_bin" | "illegal_dumping" | "psp_conduct" | "billing" | "other";
export type ComplaintChannel = "qr" | "web" | "ussd" | "whatsapp" | "call_centre" | "walk_in";
export type ComplaintStatus = "new" | "assigned" | "in_progress" | "resolved" | "closed";
export interface Complaint {
  id: string;
  ref: string;
  type: ComplaintType;
  channel: ComplaintChannel;
  wardId: string;
  premisesId?: string;
  xy: [number, number];
  text: string;
  at: string;
  dept: Dept;
  status: ComplaintStatus;
  dueAt: string;
  ownerId?: string;
  pspId?: string;
  anonymous: boolean;
  escalated?: boolean;
  resolvedAt?: string;
  closedConfirmed?: boolean;
  /** simulator plan: when this complaint will be resolved */
  eta?: string;
  history: { at: string; by: string; text: string }[];
}

export interface DumpSite {
  id: string;
  name: string;
  lgaId: string;
  xy: [number, number];
  hours: string;
  gatekeepers: string[];
  capacityT: number; // daily
  fee: number; // kobo, NGN 0 at launch (FR-104)
  weighbridge: boolean;
}
export interface GateLog {
  id: string;
  siteId: string;
  vehicleId?: string;
  plate: string;
  pspId?: string;
  at: string;
  load: Category | "mixed";
  weightT: number;
  gatekeeper: string;
  refused?: string;
  correctionOf?: string;
}
export interface Scavenger {
  id: string;
  name: string;
  siteId: string;
  idNo: string;
  registeredAt: string;
  lastSeen: string;
}

export type CaseStatus = "reported" | "verified" | "notice_issued" | "under_review" | "resolved";
export type CaseOutcome = "paid" | "community_service" | "court" | "dismissed";
export interface EnfCase {
  id: string;
  no: string;
  offence: string;
  wardId: string;
  xy: [number, number];
  at: string;
  officerId: string;
  offender: { name?: string; premisesId?: string; phone?: string; unknown: boolean };
  evidence: number;
  witnesses: number;
  status: CaseStatus;
  fine: number; // kobo
  noticeNo?: string;
  noticeAt?: string;
  finePaidAt?: string;
  outcome?: CaseOutcome;
  outcomeAt?: string;
  communityService?: { hours: number; signedOffBy?: string };
  court?: { court: string; date: string; result?: string };
  /** simulator plan: stage times [verified, notice, review, resolved] */
  plan?: string[];
  planOutcome?: CaseOutcome;
  history: { at: string; by: string; text: string }[];
}

export interface Industry {
  id: string;
  name: string;
  sector: string;
  wardId: string;
  premisesId: string;
  pspId: string;
  vendorIds: string[];
  monthlyRecyclableKg: number;
  contact: string;
  email?: string;
  phone?: string;
  address?: string;
  /** self-enlisted via the portal → Commercial approves, links premises & PSP */
  status?: "pending" | "active" | "rejected";
  appliedAt?: string;
  decidedBy?: string;
  reason?: string;
}
export interface Vendor {
  id: string;
  code: string;
  name: string;
  materials: string[];
  licence: { no: string; status: LicenceStatus; expiresAt: string };
  pspId?: string; // same company as a PSP
  phone: string;
  email?: string;
  address?: string;
  docs?: Doc[];
  /** registration / renewal workflow (FR-020) */
  application?: { kind: "new" | "renewal"; submittedAt: string; decidedBy?: string; decidedAt?: string; decision?: "approved" | "rejected"; reason?: string };
  licenceFee?: number; // kobo
}
export interface Manifest {
  id: string;
  no: string;
  industryId: string;
  vendorId: string;
  material: string;
  weightKg: number;
  date: string;
  industryConfirmed: boolean;
  vendorConfirmed: boolean;
  version: number;
  flag?: "non_designated" | "weight_mismatch";
  /** who opened the manifest in the portal */
  createdBy?: "industry" | "vendor";
}
export interface RecyclingCentre {
  id: string;
  name: string;
  wardId: string;
  capacityT: number; // monthly
  throughput: number[]; // last 6 months, tonnes
  aggregators: number;
}

export interface Outreach {
  id: string;
  wardId: string;
  date: string;
  audience: string;
  reached: number;
  officerId: string;
  followUpEnumeration: boolean;
}

export type ChangeStatus = "pending" | "active" | "superseded" | "rejected";
export interface Tariff {
  id: string;
  category: Category;
  cycle: "monthly" | "quarterly" | "per_pickup";
  amount: number; // kobo
  from: string;
  proposedBy: string;
  proposedAt: string;
  approvals: { by: string; at: string }[];
  status: ChangeStatus;
  note?: string;
}
export interface SplitRule {
  id: string;
  category: Category;
  pspPct: number; // 0..100
  from: string;
  proposedBy: string;
  proposedAt: string;
  approvals: { by: string; at: string }[];
  status: ChangeStatus;
  note?: string;
}

export interface Settings {
  eChargeRate: number; // 0.01
  eChargeCap: number; // kobo
  providerFeeRate: number;
  providerFeeFlat: number; // kobo
  providerFeeCap: number; // kobo
  waivers: { low_income: boolean; public_institution: boolean };
  settlementEveryDays: number;
  remitWindowDays: number;
  remitBlockAfter: number; // overdue batches before block
  disputeWindowH: number;
  varianceThreshold: number; // 0.1
  licenceGraceDays: number;
  licenceReminders: number[];
  reverifyMonths: number;
  duplicateRadiusM: number;
  qrTokenMinutes: number;
  gateFee: number;
  sla: Record<ComplaintType, number>; // hours
  targetMonthlyCollection: number; // kobo
  history: { at: string; by: string; text: string }[];
}

export interface AuditEntry {
  id: string;
  at: string;
  by: string;
  action: string;
  entity: string;
  entityId: string;
  detail?: string;
  before?: string;
  after?: string;
}
export interface Notification {
  id: string;
  at: string;
  to: Role | "ALL";
  text: string;
  href?: string;
  read?: boolean;
  tone?: "info" | "warning" | "critical" | "good";
}

/** Live feed item for the simulator ticker. */
export interface FeedItem {
  id: string;
  at: string;
  kind: "payment" | "pickup" | "gate" | "complaint" | "case" | "settlement" | "webhook";
  text: string;
  wardId?: string;
  amount?: number;
}

/** Ward reassignment request awaiting Operations Director override (FR-031). */
export interface AllocRequest {
  id: string;
  wardId: string;
  category: Category;
  fromPspId?: string;
  toPspId: string;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
  decidedBy?: string;
  decidedAt?: string;
}

/* ── Partner portal (FR-003): company accounts with an admin who manages sub-users ── */
export type OrgKind = "psp" | "vendor" | "parent" | "industry" | "site";
export type AccountRole = "admin" | "member" | "driver" | "gatekeeper";
export interface Account {
  id: string;
  kind: OrgKind;
  orgId: string;
  name: string;
  email: string;
  phone: string;
  role: AccountRole;
  status: "active" | "removed";
  addedAt: string;
  addedBy?: string;
}

/** Resident notice sent by an estate / CDC / market admin to its child premises. */
export interface Notice {
  id: string;
  parentId: string;
  at: string;
  by: string;
  title: string;
  text: string;
  channels: ("sms" | "whatsapp" | "email")[];
  reach: number;
}
