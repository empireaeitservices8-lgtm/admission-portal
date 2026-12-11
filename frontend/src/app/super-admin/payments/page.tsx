"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, CreditCard, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  Pagination,
  SearchInput,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  paymentsApi,
  type PaymentItem,
} from "@/lib/api-client";

export default function SuperAdminPaymentsPage() {
  const { showToast } = useToast();
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [summary, setSummary] = useState({
    totalAmount: 0,
    capturedAmount: 0,
    pendingCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<PaymentItem | null>(null);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await paymentsApi.list({
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        page,
        limit: 10,
      });
      setPayments(res.data.items);
      setSummary(res.data.summary);
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load payments",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, showToast]);

  useEffect(() => {
    void fetchPayments();
  }, [fetchPayments]);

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
          value={`INR ${summary.totalAmount.toLocaleString("en-IN")}`}
          icon={CreditCard}
          accent="blue"
        />
        <StatCard
          label="Captured Settlements"
          value={`INR ${summary.capturedAmount.toLocaleString("en-IN")}`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Pending / Authorized"
          value={summary.pendingCount}
          icon={Clock}
          accent="amber"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search student, booking code, or order ID..."
          className="w-full sm:w-80"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => {
            setPage(1);
            setStatusFilter(val);
          }}
          options={[
            { label: "Captured", value: "CAPTURED" },
            { label: "Authorized", value: "AUTHORIZED" },
            { label: "Failed", value: "FAILED" },
            { label: "Refunded", value: "REFUNDED" },
          ]}
        />
      </div>

      <DataTable
        loading={loading}
        data={payments}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r)}
        emptyTitle="No payment records found"
        emptyDescription="Gateway booking fee transactions will appear here."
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
          {
            key: "paidAt",
            header: "Timestamp",
            render: (r) => new Date(r.paidAt).toLocaleString(),
          },
        ]}
      />
      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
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
                  Booking {selected.bookingCode} &bull;{" "}
                  {new Date(selected.paidAt).toLocaleString()}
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
