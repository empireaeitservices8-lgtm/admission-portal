"use client";

import React, { useState } from "react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatusBadge,
} from "@/components/ui";
import {
  INITIAL_APPLICATIONS,
  INITIAL_BOOKINGS,
  INITIAL_PAYMENTS,
} from "@/lib/mock-admin-data";

type TabKey = "applications" | "admissions" | "payments";

export default function SuperAdminAdmissionsPage() {
  const [tab, setTab] = useState<TabKey>("applications");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  return (
    <SuperAdminShell>
      <PageHeader
        title="Applications, Admissions & Payments"
        description="Monitor student applications, confirmed seat bookings, and payment settlements."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Admissions & Payments" },
        ]}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "applications" as const, label: "Applications Monitoring" },
            { key: "admissions" as const, label: "Confirmed Admissions" },
            { key: "payments" as const, label: "Payments" },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setStatusFilter("");
              }}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
                tab === t.key
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search student or code..."
            className="w-full sm:w-64"
          />
          {tab === "applications" && (
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { label: "Submitted", value: "SUBMITTED" },
                { label: "Under Review", value: "UNDER_REVIEW" },
                { label: "Approved", value: "APPROVED" },
              ]}
            />
          )}
        </div>
      </div>

      {tab === "applications" && (
        <DataTable
          data={INITIAL_APPLICATIONS.filter(
            (a) =>
              (!search ||
                a.studentName.toLowerCase().includes(search.toLowerCase()) ||
                a.applicationNumber.toLowerCase().includes(search.toLowerCase())) &&
              (!statusFilter || a.status === statusFilter)
          )}
          rowKey={(r) => r.id}
          columns={[
            { key: "num", header: "Application #", render: (r) => r.applicationNumber },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "College", render: (r) => r.collegeName },
            { key: "course", header: "Course", render: (r) => r.courseName },
            {
              key: "consultancy",
              header: "Consultancy",
              render: (r) => r.consultancyName ?? "Direct",
            },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}

      {tab === "admissions" && (
        <DataTable
          data={INITIAL_BOOKINGS.filter(
            (b) =>
              !search ||
              b.studentName.toLowerCase().includes(search.toLowerCase()) ||
              b.bookingCode.toLowerCase().includes(search.toLowerCase())
          )}
          rowKey={(r) => r.id}
          columns={[
            { key: "code", header: "Booking Code", render: (r) => r.bookingCode },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "College", render: (r) => r.collegeName },
            { key: "course", header: "Course", render: (r) => r.courseName },
            { key: "quota", header: "Quota", render: (r) => r.quotaType },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}

      {tab === "payments" && (
        <DataTable
          data={INITIAL_PAYMENTS.filter(
            (p) =>
              !search ||
              p.studentName.toLowerCase().includes(search.toLowerCase()) ||
              p.bookingCode.toLowerCase().includes(search.toLowerCase())
          )}
          rowKey={(r) => r.id}
          columns={[
            { key: "booking", header: "Booking Code", render: (r) => r.bookingCode },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "College", render: (r) => r.collegeName },
            {
              key: "amount",
              header: "Amount",
              render: (r) => `INR ${r.amount.toLocaleString("en-IN")}`,
            },
            { key: "orderId", header: "Gateway Order", render: (r) => r.razorpayOrderId },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}
    </SuperAdminShell>
  );
}

