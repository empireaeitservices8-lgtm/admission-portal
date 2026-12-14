"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  Download,
  GraduationCap,
  Receipt,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  DataTable,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  reportsApi,
  type CollegeAdminReportData,
} from "@/lib/api-client";

export default function CollegeAdminReportsPage() {
  const { showToast } = useToast();
  const [report, setReport] = useState<CollegeAdminReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"courses" | "payments">("courses");
  const [page, setPage] = useState(1);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getCollegeAdmin({ page, limit: 20 });
      setReport(res.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load college report",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, showToast]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  function exportCsv() {
    if (!report) return;
    if (tab === "courses") {
      const header =
        "Course,Code,Degree,IntakeCapacity,TotalSeats,BookedSeats,HeldSeats,AvailableSeats,FillRatePercent,TuitionFee,BookingFee\n";
      const rows = report.courses
        .map(
          (c) =>
            `"${c.name.replace(/"/g, '""')}",${c.code},${c.degreeType},${c.intakeCapacity},${c.totalSeats},${c.bookedSeats},${c.heldSeats},${c.availableSeats},${c.fillRate},${c.tuitionFee},${c.bookingFee}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "college-course-utilization.csv";
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const header = "BookingCode,Course,Student,Email,Amount,Currency,OrderId,Status,PaidAt\n";
      const rows = report.payments
        .map(
          (p) =>
            `${p.bookingCode},"${p.courseName.replace(/"/g, '""')}","${p.studentName}","${p.studentEmail}",${p.amount},${p.currency},${p.razorpayOrderId},${p.status},${p.paidAt}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "college-payment-report.csv";
      a.click();
      URL.revokeObjectURL(url);
    }
    showToast({ type: "success", title: "Report exported", message: "CSV downloaded." });
  }

  const summary = report?.summary;
  const totalSeats = summary?.totalSeats ?? 0;
  const bookedPct =
    totalSeats > 0 ? Math.round(((summary?.bookedSeats ?? 0) / totalSeats) * 100) : 0;
  const heldPct =
    totalSeats > 0 ? Math.round(((summary?.heldSeats ?? 0) / totalSeats) * 100) : 0;

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Payment Summary & Reports"
        description={
          report?.college
            ? `Live seat utilization, fee collections, and admission conversion for ${report.college.name}.`
            : "Live fee collection summary and admission conversion reports for your college."
        }
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Payments & Reports" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchReport()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={exportCsv}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Booking Revenue"
          value={`INR ${(summary?.totalRevenue ?? 0).toLocaleString("en-IN")}`}
          subtitle={`${summary?.confirmedBookingsCount ?? 0} confirmed seat bookings`}
          icon={CreditCard}
          accent="emerald"
        />
        <StatCard
          label="Payment Transactions"
          value={summary?.transactionsCount ?? 0}
          subtitle="Recorded payment attempts"
          icon={Receipt}
          accent="blue"
        />
        <StatCard
          label="Seat Fill Rate"
          value={`${summary?.seatFillRate ?? 0}%`}
          subtitle={`${summary?.bookedSeats ?? 0} booked of ${summary?.totalSeats ?? 0} quota seats`}
          icon={TrendingUp}
          accent="violet"
        />
        <StatCard
          label="Application Conversion"
          value={`${summary?.bookingConversionRate ?? 0}%`}
          subtitle={`${summary?.applicationsCount ?? 0} total applications`}
          icon={GraduationCap}
          accent="amber"
        />
      </div>

      {/* Seat Distribution Bar */}
      <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-sm font-semibold text-slate-900">
            College Seat Capacity Breakdown
          </span>
          <div className="flex items-center gap-4 text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Booked ({summary?.bookedSeats ?? 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Held ({summary?.heldSeats ?? 0})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              Available ({summary?.availableSeats ?? 0})
            </span>
          </div>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
          {bookedPct > 0 && (
            <div className="bg-emerald-500" style={{ width: `${bookedPct}%` }} />
          )}
          {heldPct > 0 && (
            <div className="bg-amber-400" style={{ width: `${heldPct}%` }} />
          )}
        </div>
      </div>

      <div className="mb-4 flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("courses")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "courses"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Course Seat Utilization ({report?.courses.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("payments")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "payments"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Payment Transactions ({report?.pagination.total ?? 0})
        </button>
      </div>

      {tab === "courses" ? (
        <DataTable
          loading={loading}
          data={report?.courses ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No courses configured"
          emptyDescription="Add courses and seat quotas to track real-time utilization."
          columns={[
            {
              key: "name",
              header: "Course",
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-500">
                    {r.code} • {r.degreeType}
                  </p>
                </div>
              ),
            },
            { key: "quota", header: "Quota Seats", render: (r) => r.totalSeats },
            { key: "booked", header: "Booked", render: (r) => r.bookedSeats },
            { key: "held", header: "Held", render: (r) => r.heldSeats },
            { key: "available", header: "Available", render: (r) => r.availableSeats },
            {
              key: "bookingFee",
              header: "Booking Fee",
              render: (r) => `INR ${r.bookingFee.toLocaleString("en-IN")}`,
            },
            {
              key: "fillRate",
              header: "Fill Rate",
              render: (r) => (
                <div className="flex items-center gap-2">
                  <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{ width: `${Math.min(100, r.fillRate)}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-slate-700">{r.fillRate}%</span>
                </div>
              ),
            },
          ]}
        />
      ) : (
        <>
          <DataTable
            loading={loading}
            data={report?.payments ?? []}
            rowKey={(r) => r.id}
            emptyTitle="No payment transactions yet"
            emptyDescription="Real student seat-booking payments will appear here once processed."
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
              {
                key: "student",
                header: "Student",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.studentName}</p>
                    <p className="text-xs text-slate-500">{r.courseName}</p>
                  </div>
                ),
              },
              {
                key: "amount",
                header: "Amount",
                render: (r) => `${r.currency} ${r.amount.toLocaleString("en-IN")}`,
              },
              {
                key: "order",
                header: "Order ID",
                render: (r) => (
                  <span className="font-mono text-xs text-slate-600">
                    {r.razorpayOrderId}
                  </span>
                ),
              },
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
            page={report?.pagination.page ?? page}
            totalPages={report?.pagination.totalPages ?? 1}
            totalItems={report?.pagination.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
    </CollegeAdminShell>
  );
}
