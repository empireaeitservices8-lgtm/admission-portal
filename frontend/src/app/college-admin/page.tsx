"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarRange, Lock, Users } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import {
  academicsApi,
  collegesApi,
  type AcademicsOverview,
  type BlockedSeatItem,
  type CollegeDetailsItem,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { CONSULTANCY_ENABLED } from "@/lib/features";

function getAdmissionWindowStatus(start?: string | null, end?: string | null) {
  if (!start || !end) return { label: "Not Set", variant: "warning" as const };
  const now = Date.now();
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (now < s) return { label: "Upcoming", variant: "info" as const };
  if (now > e) return { label: "Closed", variant: "danger" as const };
  return { label: "Open", variant: "success" as const };
}

function formatDate(iso?: string | null) {
  if (!iso) return "Not set";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function CollegeAdminOverviewPage() {
  const { user } = useAuth();
  const [college, setCollege] = useState<CollegeDetailsItem | null>(null);
  const [overview, setOverview] = useState<AcademicsOverview | null>(null);
  const [blockedSeats, setBlockedSeats] = useState<BlockedSeatItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [colRes, ovRes, holdsRes] = await Promise.all([
          collegesApi.getMine(),
          academicsApi.overview(),
          collegesApi.listMyBlockedSeats(),
        ]);
        if (!active) return;
        setCollege(colRes.data);
        setOverview(ovRes.data);
        setBlockedSeats(holdsRes.data);
      } catch {
        // Keep graceful empty state
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const windowStatus = getAdmissionWindowStatus(
    college?.admissionStartDate,
    college?.admissionEndDate
  );
  const activeBlocked = blockedSeats.filter((b) => b.status === "ACTIVE");

  return (
    <CollegeAdminShell>
      <PageHeader
        title="College Dashboard Overview"
        description={`Manage courses, tuition fees, available seats, admission dates, and blocked seats for ${
          college?.name ?? user?.college?.name ?? "your college"
        }.`}
        breadcrumbs={[{ label: "College Portal" }, { label: "Overview" }]}
        actions={
          <Link
            href="/college-admin/inventory"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Set Admission Dates &amp; Seats
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Courses"
          value={loading ? "—" : (overview?.coursesCount ?? 0)}
          icon={BookOpen}
          accent="blue"
        />
        <StatCard
          label="Available Seats"
          value={loading ? "—" : (overview?.availableSeats ?? 0)}
          subtitle={overview ? `of ${overview.totalSeats} total seats` : undefined}
          icon={Users}
          accent="emerald"
        />
        <StatCard
          label="Active Blocked Seats"
          value={loading ? "—" : activeBlocked.length}
          subtitle={`${blockedSeats.length} total records`}
          icon={Lock}
          accent="amber"
        />
        <StatCard
          label="Admission Window"
          value={loading ? "—" : windowStatus.label}
          subtitle={
            college?.admissionStartDate && college?.admissionEndDate
              ? `${formatDate(college.admissionStartDate)} – ${formatDate(college.admissionEndDate)}`
              : "Configure in Admission Dates"
          }
          icon={CalendarRange}
          accent="violet"
        />
      </div>

      <div className="mt-8 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Blocked Seats
          </h2>
          <Link
            href="/college-admin/bookings"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            View all blocked seats &rarr;
          </Link>
        </div>

        <DataTable
          data={blockedSeats.slice(0, 8)}
          rowKey={(r) => r.id}
          loading={loading}
          emptyTitle="No blocked seats yet"
          emptyDescription={
            CONSULTANCY_ENABLED
              ? "When a student or consultancy blocks a seat in your courses, it will appear here."
              : "When a student blocks a seat in your courses, it will appear here."
          }
          columns={[
            {
              key: "student",
              header: "Student",
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.student.fullName}</p>
                  <p className="text-xs text-slate-500">{r.student.email}</p>
                </div>
              ),
            },
            {
              key: "course",
              header: "Course",
              render: (r) => `${r.course.name} (${r.course.code})`,
            },
            {
              key: "quota",
              header: "Quota",
              render: (r) => <StatusBadge status={r.quota.quotaType} variant="info" />,
            },
            ...(CONSULTANCY_ENABLED
              ? [
                  {
                    key: "consultancy",
                    header: "Consultancy",
                    render: (r: BlockedSeatItem) =>
                      r.consultancy?.name ?? "Direct Student",
                  },
                ]
              : []),
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: "expires",
              header: "Blocked On",
              render: (r) => formatDate(r.createdAt),
            },
          ]}
        />
      </div>
    </CollegeAdminShell>
  );
}
