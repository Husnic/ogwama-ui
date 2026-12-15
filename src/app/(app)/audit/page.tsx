"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Forbidden } from "@/components/guard";
import { Card, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { fdt } from "@/lib/format";
import { can } from "@/lib/rbac";
import { useMe, useStaffMap, useStore } from "@/lib/store";
import { Button } from "@/components/ui";

export default function AuditPage() {
  const me = useMe()!;
  const audit = useStore((s) => s.audit);
  const staffMap = useStaffMap();
  const accounts = useStore((s) => s.accounts);
  const acc = useMemo(() => Object.fromEntries(accounts.map((x) => [x.id, x])), [accounts]);
  const [q, setQ] = useState("");
  const [user, setUser] = useState("");
  const [entity, setEntity] = useState("");
  const entities = useMemo(() => [...new Set(audit.map((a) => a.entity))].sort(), [audit]);
  const rows = useMemo(() => audit.filter((a) => (!user || a.by === user) && (!entity || a.entity === entity) && (!q || `${a.action} ${a.detail} ${a.entityId}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 400), [audit, user, entity, q]);
  if (!can(me, "audit.view")) return <Forbidden what="the audit log" />;
  return (
    <div className="rise">
      <PageHeader eyebrow="FR-156 · FR-163 · NFR-06" title="Audit log" sub="Immutable record of every write: who, when, which record, before and after values." right={<Button onClick={() => downloadCsv("audit.csv", ["Time", "User", "Action", "Entity", "Record", "Detail", "Before", "After"], rows.map((a) => [a.at, staffMap[a.by]?.name ?? (acc[a.by] ? `${acc[a.by].name} (partner)` : a.by), a.action, a.entity, a.entityId, a.detail ?? "", a.before ?? "", a.after ?? ""]))}>Export</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 px-5 pt-5 pb-3">
          <div className="relative w-72"><Search className="absolute top-3 left-3 size-4 text-ink-3" /><Input className="pl-9" placeholder="Search action, record, detail" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select className="w-56" value={user} onChange={(e) => setUser(e.target.value)} options={[{ value: "", label: "All users" }, { value: "system", label: "System" }, ...Object.values(staffMap).map((s) => ({ value: s.id, label: s.name }))]} />
          <Select className="w-44" value={entity} onChange={(e) => setEntity(e.target.value)} options={[{ value: "", label: "All records" }, ...entities.map((x) => ({ value: x, label: x }))]} />
        </div>
        <Table>
          <thead><tr><Th>Time</Th><Th>User</Th><Th>Action</Th><Th>Record</Th><Th>Detail</Th><Th>Before → After</Th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <Td className="whitespace-nowrap">{fdt(a.at)}</Td>
                <Td>{staffMap[a.by]?.name ?? (acc[a.by] ? <>{acc[a.by].name}<span className="block text-[11px] text-ink-3">partner · {acc[a.by].kind}</span></> : a.by === "system" ? "System" : a.by)}</Td>
                <Td className="font-medium">{a.action}</Td>
                <Td className="font-mono text-[12px] text-ink-2">{a.entity}/{a.entityId.slice(0, 14)}</Td>
                <Td className="max-w-sm text-ink-2">{a.detail}</Td>
                <Td className="max-w-xs text-[12px] text-ink-3">{a.before || a.after ? `${a.before ?? "—"} → ${a.after ?? "—"}` : ""}</Td>
              </tr>
            ))}
            {!rows.length && <tr><Td colSpan={6} className="py-10 text-center text-ink-3">No entries.</Td></tr>}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
