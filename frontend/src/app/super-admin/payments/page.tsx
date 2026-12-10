"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, CreditCard, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import { INITIAL_PAYMENTS, type PaymentRecord } from "@/lib/mock-admin-data";

export default function SuperAdminPaymentsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<PaymentRecord | null>(null);

  const filtered = useMemo(() => {
    return INITIAL_PAYMENTS.filter((p) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        p.studentName.toLowerCase().includes(q) ||
        p.bookingCode.toLowerCase().includes(q) ||
        p.razorpayOrderId.toLowerCase().includes(q);
      const matchesStatus = !statusFilter || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [search, statusFilter]);

  const totalAmount = INITIAL_PAYMENTS.reduce((sum, p) => sum + p.amount, 0);
  const capturedAmount = INITIAL_PAYMENTS.filter((p) => p.status === "CAPTURED").reduce(
    (sum, p) => sum + p.amount,
    0
  );
  const pendingCount = INITIAL_PAYMENTS.filter(
    (p) => p.status !== "CAPTURED" && p.status !== "REFUNDED"
  ).length;

  return (
    <SuperAdminShell>
      <PageHeader
        title="Payments & Fee Settlements"
        description="Monitor student booking fee transactions and gateway settlement statuses."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Payments" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Payment Volume"
          value={`INR ${totalAmount.toLocaleString("en-IN")}`}
          icon={CreditCard}
          accent="blue"
        />
        <StatCard
          label="Captured Settlements"
          value={`INR ${capturedAmount.toLocaleString("en-IN")}`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Pending / Authorized"
          value={pendingCount}
          icon={Clock}
          accent="amber"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search student, booking code, or order ID..."
          className="w-full sm:w-80"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { label: "Captured", value: "CAPTURED" },
            { label: "Authorized", value: "AUTHORIZED" },
            { label: "Failed", value: "FAILED" },
            { label: "Refunded", value: "REFUNDED" },
          ]}
        />
      </div>

      <DataTable
        data={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r)}
        columns={[
          {
            key: "booking",
            header: "Booking Code",
            render: (r) => (
              <span className="font-mono text-xs font-semibold text-slate-900">
                {r.bookingCode}
              </span>
            ),
          },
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
          { key: "paidAt", header: "Timestamp", render: (r) => r.paidAt },
        ]}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Payment {selected.razorpayOrderId}
                </h3>
                <p className="text-xs text-slate-500">
                  Booking {selected.bookingCode} &bull; {selected.paidAt}
                </p>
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
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">College</dt>
                <dd className="font-medium text-slate-900">{selected.collegeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Amount</dt>
                <dd className="font-medium text-slate-900">
                  INR {selected.amount.toLocaleString("en-IN")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Gateway Order ID</dt>
                <dd className="font-mono text-xs font-medium text-slate-900">
                  {selected.razorpayOrderId}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}

