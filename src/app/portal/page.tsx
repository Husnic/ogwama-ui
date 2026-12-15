"use client";

import { CommunityHeader } from "@/components/portal/sub";
import { GatePortal, ParentPortal, gateTabs, parentTabs } from "@/components/portal/community";
import { PspPortal, pspTabs } from "@/components/portal/psp";
import { IndustryPortal, VendorPortal, industryTabs, vendorTabs } from "@/components/portal/recycling";
import { PortalShell } from "@/components/portal/shell";
import { useData, useQueryParam } from "@/lib/hooks";
import { usePartner } from "@/lib/store";

/** Partner portal (FR-003): one entry point; what you see depends on the company type and your role. */
export default function PortalPage() {
  const me = usePartner();
  const d = useData();
  const [q, setQ] = useQueryParam("tab");
  if (!me) return null;
  const { kind, orgId, role } = me.acc;
  const pending =
    kind === "psp" ? ["pending", "rejected"].includes(d.psps.find((p) => p.id === orgId)?.licence.status ?? "") :
    kind === "vendor" ? ["pending", "rejected"].includes(d.vendors.find((v) => v.id === orgId)?.licence.status ?? "") :
    kind === "industry" ? ["pending", "rejected"].includes(d.industries.find((i) => i.id === orgId)?.status ?? "") :
    kind === "parent" ? ["pending", "rejected"].includes(d.parents.find((p) => p.id === orgId)?.status ?? "") : false;

  const tabs = pending ? [] :
    kind === "psp" ? pspTabs(role, d.disputes.filter((x) => x.pspId === orgId && x.status === "open" && !x.pspEvidence).length) :
    kind === "vendor" ? vendorTabs(role, d.manifests.filter((m) => m.vendorId === orgId && !m.vendorConfirmed).length) :
    kind === "industry" ? industryTabs(role, d.manifests.filter((m) => m.industryId === orgId && !m.industryConfirmed).length) :
    kind === "parent" ? parentTabs(role) : gateTabs(role);
  const tab = tabs.find((t) => t.value === q)?.value ?? tabs[0]?.value ?? "";

  return (
    <PortalShell tabs={tabs} tab={tab} onTab={setQ} sub={<CommunityHeader />}>
      {kind === "psp" && <PspPortal tab={tab} />}
      {kind === "vendor" && <VendorPortal tab={tab} />}
      {kind === "industry" && <IndustryPortal tab={tab} />}
      {kind === "parent" && <ParentPortal tab={tab} />}
      {kind === "site" && <GatePortal tab={tab} />}
    </PortalShell>
  );
}
