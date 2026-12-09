"use client";

import React from "react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { INITIAL_AUDIT_LOGS } from "@/lib/mock-admin-data";

export default function ConsultancyReportsPage() {
  return (
    <ConsultancyShell>
      <PageHeader
        title="Consultancy Reports & Recent Activities"
        description="Conversion metrics and recent activity log for your consultancy."
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Reports" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Submitted Applications" value={24} accent="blue" />
        <StatCard label="Confirmed Seat Bookings" value={14} trend="58% conversion" accent="emerald" />
        <StatCard label="Active Staff Counselors" value={4} accent="violet" />
      </div>

      <h2 className="mb-3 text-base font-semibold text-slate-900">Recent Activities</h2>
      <DataTable
        data={INITIAL_AUDIT_LOGS}
        rowKey={(r) => r.id}
        columns={[
          { key: "time", header: "Time", render: (r) => r.createdAt },
          { key: "actor", header: "Actor", render: (r) => r.actorName },
          {
            key: "action",
            header: "Activity",
            render: (r) => <StatusBadge status={r.action} variant="info" />,
          },
          { key: "entity", header: "Record", render: (r) => `${r.entityType} #${r.entityId}` },
        ]}
      />
    </ConsultancyShell>
  );
}

