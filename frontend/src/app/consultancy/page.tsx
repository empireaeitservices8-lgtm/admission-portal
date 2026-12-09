"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, GraduationCap, Users } from "lucide-react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { usersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_APPLICATIONS, INITIAL_STAFF_STUDENTS } from "@/lib/mock-admin-data";

export default function ConsultancyOverviewPage() {
  const { user } = useAuth();
  const [staffCount, setStaffCount] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const res = await usersApi.list({ role: "CONSULTANCY_STAFF", limit: 1 });
        setStaffCount(res.pagination.total);
      } catch {
        // Ignore if offline
      }
    })();
  }, []);

  return (
    <ConsultancyShell>
      <PageHeader
        title="Consultancy Dashboard Overview"
        description={`Scoped workspace for ${user?.consultancy?.name ?? "your consultancy"}.`}
        breadcrumbs={[{ label: "Consultancy" }, { label: "Overview" }]}
        actions={
          <Link
            href="/consultancy/staff"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Manage Staff
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Active Staff Members"
          value={staffCount}
          subtitle="Live count from directory"
          icon={Users}
          accent="blue"
        />
        <StatCard
          label="Managed Students"
          value={INITIAL_STAFF_STUDENTS.length}
          icon={GraduationCap}
          accent="emerald"
        />
        <StatCard
          label="Tracked Applications"
          value={INITIAL_APPLICATIONS.filter((a) => a.consultancyName).length}
          icon={FileText}
          accent="violet"
        />
      </div>

      <div className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Student Application Progress
        </h2>
        <DataTable
          data={INITIAL_APPLICATIONS.filter((a) => a.consultancyName)}
          rowKey={(r) => r.id}
          columns={[
            { key: "num", header: "Application #", render: (r) => r.applicationNumber },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "Target College", render: (r) => r.collegeName },
            {
              key: "staff",
              header: "Assigned Staff",
              render: (r) => r.assignedStaffName ?? "Unassigned",
            },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      </div>
    </ConsultancyShell>
  );
}

