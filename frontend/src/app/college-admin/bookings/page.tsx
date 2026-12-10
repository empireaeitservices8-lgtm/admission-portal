"use client";

import React, { useEffect, useState } from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { DataTable, PageHeader, StatusBadge, useToast } from "@/components/ui";
import {
  ApiClientError,
  collegesApi,
  type BlockedSeatItem,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

type FilterTab = "ALL" | "ACTIVE" | "CONVERTED" | "EXPIRED" | "RELEASED";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CollegeBlockedSeatsPage() {
  const { showToast } = useToast();
  const [blockedSeats, setBlockedSeats] = useState<BlockedSeatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>("ALL");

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

  const visible =
    tab === "ALL"
      ? blockedSeats
      : blockedSeats.filter((item) => item.status === tab);

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Blocked Seats"
        description="View students and consultancies who have blocked seats in your college courses. Seat-blocking payments are handled directly by the platform."
        breadcrumbs={[
          { label: "College Portal", href: "/college-admin" },
          { label: "Blocked Seats" },
        ]}
      />

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(["ALL", "ACTIVE", "CONVERTED", "EXPIRED", "RELEASED"] as FilterTab[]).map(
          (status) => (
            <button
              key={status}
              type="button"
              onClick={() => setTab(status)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium ${
                tab === status
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {status === "ALL" ? `All (${blockedSeats.length})` : status}
            </button>
          )
        )}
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
            header: "Student",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.student.fullName}</p>
                <p className="text-xs text-slate-500">
                  {r.student.email}
                  {r.student.phone ? ` • ${r.student.phone}` : ""}
                </p>
              </div>
            ),
          },
          {
            key: "course",
            header: "Course",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.course.name}</p>
                <p className="text-xs text-slate-500">
                  {r.course.code} &bull; Tuition: INR{" "}
                  {Number(r.course.tuitionFee).toLocaleString("en-IN")}
                </p>
              </div>
            ),
          },
          {
            key: "quota",
            header: "Quota & Seats Left",
            render: (r) => (
              <div>
                <StatusBadge status={r.quota.quotaType} variant="info" />
                <p className="mt-1 text-xs text-slate-500">
                  {r.quota.availableSeats} / {r.quota.totalSeats} left ({r.quota.academicYear})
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
