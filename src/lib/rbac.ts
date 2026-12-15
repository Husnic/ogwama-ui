import type { Role, Staff } from "./types";

/* Permission matrix (§3.2). One place decides navigation, pages and buttons. */
export type Action =
  | "dashboard.view"
  | "map.view"
  | "allocation.manage"
  | "allocation.override"
  | "psp.view"
  | "psp.verify"
  | "psp.approve"
  | "premises.view"
  | "premises.enumerate"
  | "premises.verify"
  | "finance.view"
  | "finance.settle"
  | "finance.reconcile"
  | "finance.field"
  | "refund.request"
  | "refund.approve"
  | "tariff.propose"
  | "tariff.approve"
  | "pickups.view"
  | "dispute.decide"
  | "complaints.view"
  | "complaints.handle"
  | "dumpsites.view"
  | "gate.log"
  | "enforcement.view"
  | "case.capture"
  | "case.approve"
  | "industry.view"
  | "industry.manage"
  | "recycling.manage"
  | "performance.view"
  | "reports.view"
  | "reports.export"
  | "settings.manage"
  | "staff.manage"
  | "audit.view"
  | "outreach.log"
  | "config.view";

const ALL_READ: Action[] = ["dashboard.view", "map.view", "psp.view", "premises.view", "pickups.view", "complaints.view", "performance.view", "reports.view"];

const M: Record<Role, Action[]> = {
  SUPER_ADMIN: ["config.view", "dashboard.view", "map.view", "settings.manage", "staff.manage", "audit.view", "reports.view", "psp.view", "premises.view"],
  EXECUTIVE: [...ALL_READ, "finance.view", "dumpsites.view", "enforcement.view", "industry.view", "reports.export", "audit.view", "tariff.approve", "config.view"],
  OPS_OFFICER: [...ALL_READ, "allocation.manage", "psp.verify", "premises.enumerate", "premises.verify", "dispute.decide", "complaints.handle", "dumpsites.view", "gate.log", "reports.export"],
  OPS_DIRECTOR: [...ALL_READ, "allocation.manage", "allocation.override", "psp.approve", "dispute.decide", "complaints.handle", "dumpsites.view", "finance.view", "reports.export", "enforcement.view"],
  COMMERCIAL_OFFICER: [...ALL_READ, "industry.view", "industry.manage", "complaints.handle", "finance.view", "reports.export"],
  PLANNING_ANALYST: [...ALL_READ, "finance.view", "dumpsites.view", "enforcement.view", "industry.view", "reports.export", "audit.view"],
  SANITATION_OFFICER: ["dashboard.view", "map.view", "premises.view", "premises.enumerate", "premises.verify", "complaints.view", "complaints.handle", "pickups.view", "outreach.log", "reports.view"],
  RECYCLING_OFFICER: [...ALL_READ, "industry.view", "recycling.manage", "dumpsites.view"],
  ENFORCEMENT_OFFICER: ["dashboard.view", "map.view", "premises.view", "enforcement.view", "case.capture", "complaints.view", "complaints.handle", "reports.view"],
  ENFORCEMENT_SUPERVISOR: [...ALL_READ, "enforcement.view", "case.capture", "case.approve", "complaints.handle", "reports.export"],
  FINANCE_OFFICER: [...ALL_READ, "finance.view", "finance.settle", "finance.reconcile", "finance.field", "refund.request", "tariff.propose", "config.view", "complaints.handle", "reports.export"],
  FINANCE_APPROVER: [...ALL_READ, "finance.view", "refund.approve", "tariff.approve", "config.view", "finance.field", "reports.export"],
};

export function can(user: Staff | null | undefined, action: Action) {
  return !!user && user.status === "active" && M[user.role].includes(action);
}
/** Ward-limited roles see only their LGAs (FR-117). Returns null for state-wide. */
export function lgaScope(user: Staff | null | undefined): string[] | null {
  if (!user) return [];
  return user.role === "SANITATION_OFFICER" || user.role === "ENFORCEMENT_OFFICER" ? user.lgaIds : null;
}
