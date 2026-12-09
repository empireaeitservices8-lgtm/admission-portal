"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, CheckSquare, FileText, Users } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_APPLICATIONS, INITIAL_BOOKINGS, INITIAL_COURSES } from "@/lib/mock-admin-data";

export default function CollegeAdminOverviewPage() {
  const { user } = useAuth();
  const collegeId = user?.college?.id ?? "col_1";
  const collegeApps = INITIAL_APPLICATIONS.filter((a) => a.collegeId === collegeId);
  const collegeCourses = INITIAL_COURSES.filter((c) => c.collegeId === collegeId);
  const collegeBookings = INITIAL_BOOKINGS.filter((b) => b.collegeId === collegeId);

  return (
    <CollegeAdminShell>
      <PageHeader
        title="College Dashboard Overview"
        description={`Scoped operational view for ${user?.college?.name ?? "your assigned college"}.`}
        breadcrumbs={[{ label: "College Admin" }, { label: "Overview" }]}
        actions={
          <Link
            href="/college-admin/applications"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Review Applications
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Courses"
          value={collegeCourses.length}
          icon={BookOpen}
          accent="blue"
        />
        <StatCard
          label="Student Applications"
          value={collegeApps.length}
          icon={FileText}
          accent="amber"
        />
        <StatCard
          label="Booking Requests"
          value={collegeBookings.length}
          icon={CheckSquare}
          accent="emerald"
        />
        <StatCard
          label="Total Intake"
          value={collegeCourses.reduce((s, c) => s + c.intakeCapacity, 0)}
          icon={Users}
          accent="violet"
        />
      </div>

      <div className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Recent Student Applications
        </h2>
        <DataTable
          data={collegeApps}
          rowKey={(r) => r.id}
          columns={[
            { key: "num", header: "Application #", render: (r) => r.applicationNumber },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "course", header: "Course", render: (r) => r.courseName },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
            { key: "submitted", header: "Submitted", render: (r) => r.submittedAt },
          ]}
        />
      </div>
    </CollegeAdminShell>
  );
}

