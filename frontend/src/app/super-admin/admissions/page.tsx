"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, Ticket, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import { INITIAL_BOOKINGS, type BookingRecord } from "@/lib/mock-admin-data";

export default function SuperAdminAdmissionsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<BookingRecord | null>(null);

  const filtered = useMemo(() => {
    return INITIAL_BOOKINGS.filter((b) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        b.studentName.toLowerCase().includes(q) ||
        b.bookingCode.toLowerCase().includes(q) ||
        b.collegeName.toLowerCase().includes(q);
      const matchesStatus = !statusFilter || b.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [search, statusFilter]);

  const confirmedCount = INITIAL_BOOKINGS.filter((b) => b.status === "CONFIRMED").length;
  const pendingCount = INITIAL_BOOKINGS.filter(
    (b) => b.status === "PENDING_PAYMENT"
  ).length;

  return (
    <SuperAdminShell>
      <PageHeader
        title="Seat Bookings"
        description="View confirmed seat bookings and active seat booking requests."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Seat Bookings" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Bookings"
          value={INITIAL_BOOKINGS.length}
          icon={Ticket}
          accent="blue"
        />
        <StatCard
          label="Confirmed Seat Bookings"
          value={confirmedCount}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Pending Payment"
          value={pendingCount}
          icon={Clock}
          accent="amber"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search student, booking code, or college..."
          className="w-full sm:w-80"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: "Confirmed", value: "CONFIRMED" },
            { label: "Pending Payment", value: "PENDING_PAYMENT" },
            { label: "Cancelled", value: "CANCELLED" },
          ]}
        />
      </div>

      <DataTable
        data={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r)}
        columns={[
          {
            key: "code",
            header: "Booking Code",
            render: (r) => (
              <span className="font-mono text-xs font-semibold text-slate-900">
                {r.bookingCode}
              </span>
            ),
          },
          { key: "student", header: "Student", render: (r) => r.studentName },
          { key: "college", header: "College", render: (r) => r.collegeName },
          { key: "course", header: "Course", render: (r) => r.courseName },
          {
            key: "quota",
            header: "Quota",
            render: (r) => <StatusBadge status={r.quotaType} variant="info" />,
          },
          {
            key: "amount",
            header: "Booking Fee",
            render: (r) => `INR ${r.amount.toLocaleString("en-IN")}`,
          },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
        ]}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Booking {selected.bookingCode}
                </h3>
                <p className="text-xs text-slate-500">Booked on {selected.bookedAt}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Student</dt>
                <dd className="font-medium text-slate-900">{selected.studentName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">College</dt>
                <dd className="font-medium text-slate-900">{selected.collegeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">{selected.courseName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Quota</dt>
                <dd className="font-medium text-slate-900">{selected.quotaType}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Booking Fee</dt>
                <dd className="font-medium text-slate-900">
                  INR {selected.amount.toLocaleString("en-IN")}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}
