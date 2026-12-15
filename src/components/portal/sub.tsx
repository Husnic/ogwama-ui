"use client";

import { LICENCE_META, PARENT_META } from "@/lib/catalog";
import { useData } from "@/lib/hooks";
import { ts } from "@/lib/periods";
import { licenceState, usePartner, useWardMap } from "@/lib/store";

/** One-line context under the organisation name in the portal header. */
export function CommunityHeader() {
  const me = usePartner();
  const d = useData();
  const wardMap = useWardMap();
  if (!me) return null;
  const { kind, orgId } = me.acc;
  const now = ts(d.clock);
  if (kind === "psp") {
    const p = d.psps.find((x) => x.id === orgId)!;
    return <>{p.code} · licence {LICENCE_META[licenceState(p, now, d.settings)].label.toLowerCase()} · {p.categories.join(", ")}</>;
  }
  if (kind === "vendor") {
    const v = d.vendors.find((x) => x.id === orgId)!;
    return <>{v.code} · licensed waste vendor · {v.materials.join(", ")}</>;
  }
  if (kind === "industry") {
    const i = d.industries.find((x) => x.id === orgId)!;
    return <>{i.sector} · {wardMap[i.wardId]?.name}</>;
  }
  if (kind === "parent") {
    const p = d.parents.find((x) => x.id === orgId)!;
    return <>{PARENT_META[p.type]} · {wardMap[p.wardId]?.name}</>;
  }
  const s = d.sites.find((x) => x.id === orgId)!;
  return <>Government-designated dump site · {s.hours} · {s.weighbridge ? "weighbridge" : "no weighbridge"}</>;
}
