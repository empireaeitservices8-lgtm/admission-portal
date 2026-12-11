"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, FileText, GraduationCap } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import {
  applicationsApi,
  bookingsApi,
  type ApplicationItem,
} from "@/lib/api-client";

export default function StaffOverviewPage() {
  const [assigned, setAssigned] = useState<ApplicationItem[]>([]);
  const [totalAssigned, setTotalAssigned] = useState(0);
  const [pendingBookingsCount, setPendingBookingsCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [appsRes, bookingsRes] = await Promise.all([
          applicationsApi.list({ limit: 10 }),
          bookingsApi.list({ limit: 1 }),
        ]);
        setAssigned(appsRes.data.items);
        setTotalAssigned(appsRes.data.summary.totalApplications);
        setPendingBookingsCount(bookingsRes.data.summary.pendingPaymentCount);
      } catch {
        // Keep defaults if offline
      } finally {
        setLoading(false);
      }
    })();
  }, []);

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
          value={totalAssigned}
          icon={GraduationCap}
          accent="blue"
        />
        <StatCard
          label="Active Applications"
          value={totalAssigned}
          icon={FileText}
          accent="amber"
        />
        <StatCard
          label="Pending Bookings"
          value={pendingBookingsCount}
          icon={CalendarCheck}
          accent="emerald"
        />
      </div>

      <div className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Your Assigned Students</h2>
        <DataTable
          loading={loading}
          data={assigned}
          rowKey={(r) => r.id}
          emptyTitle="No assigned students yet"
          emptyDescription="Students assigned to you by your consultancy admin will appear here."
          columns={[
            { key: "name", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "Target College", render: (r) => r.collegeName },
            { key: "course", header: "Course", render: (r) => r.courseName },
            {
              key: "appStatus",
              header: "Application",
              render: (r) => <StatusBadge status={r.status} />,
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
