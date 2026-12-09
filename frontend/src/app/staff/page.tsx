"use client";

import React from "react";
import Link from "next/link";
import { CalendarCheck, FileText, GraduationCap } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { INITIAL_STAFF_STUDENTS } from "@/lib/mock-admin-data";

export default function StaffOverviewPage() {
  const assigned = INITIAL_STAFF_STUDENTS.filter((s) => s.assignedStaffId === "staff_1");

  return (
    <StaffShell>
      <PageHeader
        title="Staff Dashboard Overview"
        description="Track your assigned students, application progress, and seat bookings."
        breadcrumbs={[{ label: "Staff Portal" }, { label: "Overview" }]}
        actions={
          <Link
            href="/staff/applications"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Add Follow-Up Note
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Assigned Students"
          value={assigned.length}
          icon={GraduationCap}
          accent="blue"
        />
        <StatCard
          label="Active Applications"
          value={assigned.length}
          icon={FileText}
          accent="amber"
        />
        <StatCard
          label="Pending Bookings"
          value={assigned.filter((s) => s.bookingStatus === "PENDING_PAYMENT").length}
          icon={CalendarCheck}
          accent="emerald"
        />
      </div>

      <div className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Your Assigned Students</h2>
        <DataTable
          data={assigned}
          rowKey={(r) => r.id}
          columns={[
            { key: "name", header: "Student", render: (r) => r.name },
            { key: "college", header: "Target College", render: (r) => r.targetCollege },
            { key: "course", header: "Course", render: (r) => r.targetCourse },
            {
              key: "appStatus",
              header: "Application",
              render: (r) => <StatusBadge status={r.applicationStatus} />,
            },
            {
              key: "bookingStatus",
              header: "Booking",
              render: (r) => <StatusBadge status={r.bookingStatus} />,
            },
          ]}
        />
      </div>
    </StaffShell>
  );
}

