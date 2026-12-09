"use client";

import React, { useState } from "react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import { DataTable, PageHeader, SearchInput, StatusBadge } from "@/components/ui";
import { INITIAL_AUDIT_LOGS } from "@/lib/mock-admin-data";

export default function SuperAdminAuditLogsPage() {
  const [search, setSearch] = useState("");

  const filtered = INITIAL_AUDIT_LOGS.filter(
    (log) =>
      !search ||
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      log.actorName.toLowerCase().includes(search.toLowerCase()) ||
      log.entityType.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <SuperAdminShell>
      <PageHeader
        title="Audit Logs"
        description="Immutable security and administrative event trail."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Audit Logs" },
        ]}
      />

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search action, actor, or entity..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        data={filtered}
        rowKey={(r) => r.id}
        columns={[
          { key: "time", header: "Timestamp", render: (r) => r.createdAt },
          {
            key: "actor",
            header: "Actor",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.actorName}</p>
                <p className="text-xs text-slate-500">{r.actorRole}</p>
              </div>
            ),
          },
          {
            key: "action",
            header: "Action",
            render: (r) => <StatusBadge status={r.action} variant="info" />,
          },
          {
            key: "entity",
            header: "Entity",
            render: (r) => `${r.entityType} (${r.entityId})`,
          },
        ]}
      />
    </SuperAdminShell>
  );
}

