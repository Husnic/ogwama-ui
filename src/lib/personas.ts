import type { Account, Bill, Industry, Parent, Premises, Psp, Vendor } from "./types";

export interface PartnerPersona {
  key: string;
  label: string;
  blurb: string;
  accountId: string;
  icon: "truck" | "steering" | "recycle" | "estate" | "cdc" | "market" | "factory" | "gate" | "clock";
}

/** Demo entry points into the partner portal, picked from the seeded company accounts. */
export function partnerPersonas(w: { accounts: Account[]; psps: Psp[]; vendors: Vendor[]; parents: Parent[]; industries: Industry[]; premises: Premises[]; bills: Bill[] }): PartnerPersona[] {
  const acc = (f: (a: Account) => boolean) => w.accounts.find((a) => a.status === "active" && f(a));
  const pspActive = w.psps.find((p) => p.id === "psp01") ?? w.psps.find((p) => p.licence.status === "active");
  // prefer the entity with the most unpaid member bills, so bulk payment has something to do
  const parentOfPrem = new Map(w.premises.filter((p) => p.parentId).map((p) => [p.id, p.parentId!]));
  const owing: Record<string, number> = {};
  for (const b of w.bills) if (b.status !== "paid") { const pa = parentOfPrem.get(b.premisesId); if (pa) owing[pa] = (owing[pa] ?? 0) + 1; }
  const parentOf = (t: Parent["type"]) => w.parents.filter((p) => p.type === t && p.status !== "pending" && p.status !== "rejected" && (t !== "estate" || p.bulkPay)).sort((a, b) => (owing[b.id] ?? 0) - (owing[a.id] ?? 0))[0];
  const out: (PartnerPersona | null)[] = [
    pick("psp-admin", "PSP admin", "Fleet, schedules, settlements, licence", acc((a) => a.kind === "psp" && a.orgId === pspActive?.id && a.role === "admin"), "truck"),
    pick("psp-driver", "PSP driver", "Today's route, confirm pickups", acc((a) => a.kind === "psp" && a.orgId === pspActive?.id && a.role === "driver"), "steering"),
    pick("vendor", "Waste vendor", "Manifests, designated industries", acc((a) => a.kind === "vendor" && !w.vendors.find((v) => v.id === a.orgId && v.licence.status === "pending")), "recycle"),
    pick("industry", "Industry admin", "Invoices, recyclables handovers", acc((a) => a.kind === "industry" && w.industries.find((i) => i.id === a.orgId)?.status !== "pending"), "factory"),
    pick("estate", "Estate manager", "Members, bulk payment, notices", acc((a) => a.kind === "parent" && a.orgId === parentOf("estate")?.id), "estate"),
    pick("cdc", "CDC chair", "Community premises & notices", acc((a) => a.kind === "parent" && a.orgId === parentOf("cdc")?.id), "cdc"),
    pick("market", "Market association", "Stalls, dues, notices", acc((a) => a.kind === "parent" && a.orgId === parentOf("market")?.id), "market"),
    pick("gate", "Dump-site gatekeeper", "Gate log, tonnage, scavengers", acc((a) => a.kind === "site" && a.role === "admin"), "gate"),
    pick("pending", "New applicant", "PSP application awaiting review", acc((a) => a.kind === "psp" && w.psps.find((p) => p.id === a.orgId)?.licence.status === "pending"), "clock"),
  ];
  return out.filter(Boolean) as PartnerPersona[];
}

function pick(key: string, label: string, blurb: string, a: Account | undefined, icon: PartnerPersona["icon"]): PartnerPersona | null {
  return a ? { key, label, blurb, accountId: a.id, icon } : null;
}
