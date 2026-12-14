
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  collegesApi,
  type BlockedSeatItem,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const STATUS_OPTIONS = [
  { label: "Active", value: "ACTIVE" },
  { label: "Converted", value: "CONVERTED" },
  { label: "Expired", value: "EXPIRED" },
];

function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function CollegeBlockedSeatsPage() {
  const { showToast } = useToast();
  const [blockedSeats, setBlockedSeats] = useState<BlockedSeatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await collegesApi.listMyBlockedSeats();
        if (active) setBlockedSeats(res.data);
      } catch (err) {
        if (active) {
          showToast({
            type: "error",
            title: "Failed to load blocked seats",
            message: err instanceof ApiClientError ? err.message : undefined,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [showToast]);

  const activeCount = useMemo(
    () => blockedSeats.filter((item) => item.status === "ACTIVE").length,
    [blockedSeats]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();

    return blockedSeats.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (!q) return true;

      return (
        item.student.fullName.toLowerCase().includes(q) ||
        item.course.name.toLowerCase().includes(q)
      );
    });
  }, [blockedSeats, search, statusFilter]);

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Blocked Seats"
        description="View students and consultancies who have blocked seats in your college courses."
        breadcrumbs={[
          { label: "College Portal", href: "/college-admin" },
          { label: "Blocked Seats" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Total Blocked"
          value={loading ? "—" : blockedSeats.length}
          icon={Lock}
          accent="blue"
        />
        <StatCard
          label="Currently Active"
          value={loading ? "—" : activeCount}
          icon={ShieldCheck}
          accent="emerald"
        />
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by student name or course name..."
          className="w-full sm:max-w-sm"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={STATUS_OPTIONS}
        />
      </div>

      <DataTable
        data={visible}
        rowKey={(r) => r.id}
        loading={loading}
        emptyTitle="No blocked seats found"
        emptyDescription="Seats blocked by students or consultancies will appear here."
        columns={[
          {
            key: "student",
            header: "Student Name",
            render: (r) => (
              <span className="font-medium text-slate-900">
                {r.student.fullName}
              </span>
            ),
          },
          {
            key: "course",
            header: "Course",
            render: (r) => r.course.name,
          },
          {
            key: "quota",
            header: "Quota & Seats Left",
            render: (r) => (
              <div>
                <StatusBadge status={r.quota.quotaType} variant="info" />
                <p className="mt-1 text-xs text-slate-500">
                  {r.quota.availableSeats} / {r.quota.totalSeats} left (
                  {r.quota.academicYear})
                </p>
              </div>
            ),
          },
          ...(CONSULTANCY_ENABLED
            ? [
                {
                  key: "consultancy",
                  header: "Blocked Via",
                  render: (r: BlockedSeatItem) =>
                    r.consultancy
                      ? `${r.consultancy.name} (${r.consultancy.code})`
                      : "Direct Student",
                },
              ]
            : []),
          {
            key: "blockedAt",
            header: "Blocked On",
            render: (r) => formatDateTime(r.createdAt),
          },
          {
            key: "expiresAt",
            header: "Hold Expires",
            render: (r) => formatDateTime(r.expiresAt),
          },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
        ]}
      />
    </CollegeAdminShell>
  );
}
