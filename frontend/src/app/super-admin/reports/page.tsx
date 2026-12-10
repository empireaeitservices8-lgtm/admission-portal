"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Layers,
  RefreshCw,
} from "lucide-react";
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
  reportsApi,
  type SuperAdminReportData,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function SuperAdminReportsPage() {
  const { showToast } = useToast();
  const [report, setReport] = useState<SuperAdminReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getSuperAdmin({
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(statusFilter ? { isActive: statusFilter === "ACTIVE" } : {}),
        page,
        limit: 20,
      });
      setReport(res.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load platform report",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, showToast]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await reportsApi.getSuperAdmin({
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(statusFilter ? { isActive: statusFilter === "ACTIVE" } : {}),
        page: 1,
        limit: 200,
      });
      const rowsData = res.data.colleges;
      const header =
        "College,Code,City,State,Status,Courses,Applications,TotalSeats,BookedSeats,HeldSeats,AvailableSeats,FillRatePercent\n";
      const rows = rowsData
        .map(
          (c) =>
            `"${c.name.replace(/"/g, '""')}",${c.code},"${c.city}","${c.state}",${
              c.isActive ? "ACTIVE" : "INACTIVE"
            },${c.coursesCount},${c.applicationsCount},${c.totalSeats},${c.bookedSeats},${c.heldSeats},${c.availableSeats},${c.fillRate}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "seatblock-platform-report.csv";
      a.click();
      URL.revokeObjectURL(url);
      showToast({
        type: "success",
        title: "Report exported",
        message: `Downloaded ${rowsData.length} college record(s).`,
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Export failed",
        message: err instanceof ApiClientError ? err.message : "Could not export report",
      });
    } finally {
      setExporting(false);
    }
  }

  const summary = report?.summary;
  const totalSeats = summary?.totalSeats ?? 0;
  const bookedPct =
    totalSeats > 0 ? Math.round(((summary?.bookedSeats ?? 0) / totalSeats) * 100) : 0;
  const heldPct =
    totalSeats > 0 ? Math.round(((summary?.heldSeats ?? 0) / totalSeats) * 100) : 0;
  const availablePct = Math.max(0, 100 - bookedPct - heldPct);

  return (
    <SuperAdminShell>
      <PageHeader
        title="Platform Reports"
        description="Live seat utilization, enrollment conversion, and college performance metrics."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Reports" },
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
              disabled={exporting || !report}
              onClick={() => void exportCsv()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? "Exporting..." : "Export CSV"}</span>
            </button>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Seat Capacity"
          value={(summary?.totalSeats ?? 0).toLocaleString("en-IN")}
          subtitle={`${(summary?.availableSeats ?? 0).toLocaleString("en-IN")} available • ${(summary?.heldSeats ?? 0).toLocaleString("en-IN")} held`}
          icon={Layers}
          accent="blue"
        />
        <StatCard
          label="Total Booked Seats"
          value={(summary?.bookedSeats ?? 0).toLocaleString("en-IN")}
          trend={`${summary?.utilizationRate ?? 0}% utilization`}
          icon={CheckCircle2}
          accent="emerald"
        />
        {CONSULTANCY_ENABLED ? (
          <StatCard
            label="Active Consultancies"
            value={summary?.activeConsultancies ?? 0}
            subtitle={`${summary?.totalConsultancies ?? 0} total • ${summary?.activeColleges ?? 0}/${summary?.totalColleges ?? 0} active colleges`}
            icon={Briefcase}
            accent="violet"
          />
        ) : (
          <StatCard
            label="Active Colleges"
            value={summary?.activeColleges ?? 0}
            subtitle={`${summary?.totalColleges ?? 0} total • ${summary?.totalCourses ?? 0} courses`}
            icon={Building2}
            accent="violet"
          />
        )}
        <StatCard
          label="Collected Revenue"
          value={`INR ${(summary?.totalRevenue ?? 0).toLocaleString("en-IN")}`}
          subtitle={`${summary?.confirmedBookings ?? 0} bookings • ${summary?.totalApplications ?? 0} applications`}
          icon={CreditCard}
          accent="amber"
        />
      </div>

      {/* Platform Seat Utilization Bar */}
      <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Platform Seat Distribution
            </h2>
            <p className="text-xs text-slate-500">
              Live quota allocation across {summary?.totalCourses ?? 0} registered courses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Booked ({bookedPct}%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Held ({heldPct}%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              Available ({totalSeats > 0 ? availablePct : 0}%)
            </span>
          </div>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
          {bookedPct > 0 && (
            <div
              className="bg-emerald-500 transition-all"
              style={{ width: `${bookedPct}%` }}
            />
          )}
          {heldPct > 0 && (
            <div
              className="bg-amber-400 transition-all"
              style={{ width: `${heldPct}%` }}
            />
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search college name, code, city, or state..."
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
            { label: "Active", value: "ACTIVE" },
            { label: "Inactive / Pending", value: "INACTIVE" },
          ]}
        />
      </div>

      <DataTable
        loading={loading}
        data={report?.colleges ?? []}
        rowKey={(r) => r.id}
        emptyTitle="No college report records"
        emptyDescription="Add or import colleges and configure seat quotas to see live utilization metrics."
        columns={[
          {
            key: "name",
            header: "College",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.name}</p>
                <p className="text-xs text-slate-500">{r.code}</p>
              </div>
            ),
          },
          {
            key: "location",
            header: "Location",
            render: (r) => `${r.city}, ${r.state}`,
          },
          {
            key: "status",
            header: "Status",
            render: (r) => (
              <StatusBadge
                status={r.isActive ? "ACTIVE" : "INACTIVE"}
                label={r.isActive ? "Active" : "Inactive"}
              />
            ),
          },
          { key: "courses", header: "Courses", render: (r) => r.coursesCount },
          {
            key: "total",
            header: "Total Seats",
            render: (r) => r.totalSeats.toLocaleString("en-IN"),
          },
          {
            key: "booked",
            header: "Booked",
            render: (r) => r.bookedSeats.toLocaleString("en-IN"),
          },
          {
            key: "held",
            header: "Held",
            render: (r) => r.heldSeats.toLocaleString("en-IN"),
          },
          {
            key: "available",
            header: "Available",
            render: (r) => r.availableSeats.toLocaleString("en-IN"),
          },
          {
            key: "rate",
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

      <Pagination
        page={report?.pagination.page ?? page}
        totalPages={report?.pagination.totalPages ?? 1}
        totalItems={report?.pagination.total ?? 0}
        onPageChange={setPage}
      />
    </SuperAdminShell>
  );
}
