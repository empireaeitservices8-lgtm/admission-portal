"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, FileText, X } from "lucide-react";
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
  applicationsApi,
  type ApplicationItem,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const PROGRESS_STEPS: Array<{ key: ApplicationItem["status"]; label: string }> = [
  { key: "SUBMITTED", label: "Submitted" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "APPROVED", label: "Approved" },
  { key: "ENROLLED", label: "Enrolled" },
];

function getStepIndex(status: ApplicationItem["status"]): number {
  const idx = PROGRESS_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export default function SuperAdminApplicationsPage() {
  const { showToast } = useToast();
  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [summary, setSummary] = useState({
    totalApplications: 0,
    underReviewCount: 0,
    approvedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<ApplicationItem | null>(null);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await applicationsApi.list({
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(sourceFilter === "DIRECT" || sourceFilter === "CONSULTANCY"
          ? { source: sourceFilter }
          : {}),
        page,
        limit: 10,
      });
      setApps(res.data.items);
      setSummary({
        totalApplications: res.data.summary.totalApplications,
        underReviewCount: res.data.summary.underReviewCount,
        approvedCount: res.data.summary.approvedCount,
      });
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load applications",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, sourceFilter, showToast]);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  return (
    <SuperAdminShell>
      <PageHeader
        title="Student Applications"
        description={
          CONSULTANCY_ENABLED
            ? "Track every student application across colleges, consultancies, and approval stages."
            : "Track every student application across colleges and approval stages."
        }
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Applications" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Applications"
          value={summary.totalApplications}
          icon={FileText}
          accent="blue"
        />
        <StatCard
          label="Pending / Under Review"
          value={summary.underReviewCount}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Approved"
          value={summary.approvedCount}
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search student, application #, college, or course..."
          className="w-full sm:w-80"
        />
        <div className="flex flex-wrap items-center gap-2">
          {CONSULTANCY_ENABLED && (
            <FilterDropdown
              label="Source"
              value={sourceFilter}
              onChange={(val) => {
                setPage(1);
                setSourceFilter(val);
              }}
              options={[
                { label: "Direct Student", value: "DIRECT" },
                { label: "Via Consultancy", value: "CONSULTANCY" },
              ]}
            />
          )}
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(val) => {
              setPage(1);
              setStatusFilter(val);
            }}
            options={[
              { label: "Submitted", value: "SUBMITTED" },
              { label: "Under Review", value: "UNDER_REVIEW" },
              { label: "Approved", value: "APPROVED" },
              { label: "Rejected", value: "REJECTED" },
            ]}
          />
        </div>
      </div>

      <DataTable
        loading={loading}
        data={apps}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r)}
        emptyTitle="No applications found"
        emptyDescription="Submitted student applications across colleges will appear here."
        columns={[
          {
            key: "num",
            header: "Application #",
            render: (r) => (
              <span className="font-mono text-xs font-semibold text-slate-900">
                {r.applicationNumber}
              </span>
            ),
          },
          {
            key: "student",
            header: "Student",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.studentName}</p>
                <p className="text-xs text-slate-500">{r.studentEmail}</p>
              </div>
            ),
          },
          { key: "college", header: "College", render: (r) => r.collegeName },
          { key: "course", header: "Course", render: (r) => r.courseName },
          ...(CONSULTANCY_ENABLED
            ? [
                {
                  key: "source",
                  header: "Source",
                  render: (r: ApplicationItem) => r.consultancyName ?? "Direct",
                },
              ]
            : []),
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: "actions",
            header: "Action",
            render: (r) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(r);
                }}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Track Progress
              </button>
            ),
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
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold text-slate-900">
                    {selected.studentName}
                  </h3>
                  <StatusBadge status={selected.status} />
                </div>
                <p className="text-xs text-slate-500">
                  {selected.applicationNumber} &bull; Submitted{" "}
                  {new Date(selected.submittedAt).toLocaleDateString()}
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

            <div className="mb-6">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Application Progress
              </p>
              <div className="grid grid-cols-4 gap-2">
                {PROGRESS_STEPS.map((step, idx) => {
                  const activeIdx = getStepIndex(selected.status);
                  const completed = idx <= activeIdx && selected.status !== "REJECTED";
                  return (
                    <div
                      key={step.key}
                      className={`rounded-lg border p-2.5 text-center text-xs font-medium ${
                        completed
                          ? "border-blue-200 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      {step.label}
                    </div>
                  );
                })}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Student Email</dt>
                <dd className="font-medium text-slate-900">{selected.studentEmail}</dd>
              </div>
              {CONSULTANCY_ENABLED && (
                <div>
                  <dt className="text-xs text-slate-500">Application Channel</dt>
                  <dd className="font-medium text-slate-900">
                    {selected.consultancyName ?? "Direct Student"}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Target College</dt>
                <dd className="font-medium text-slate-900">{selected.collegeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Target Course</dt>
                <dd className="font-medium text-slate-900">{selected.courseName}</dd>
              </div>
              {selected.assignedStaffName && (
                <div>
                  <dt className="text-xs text-slate-500">Assigned Counselor</dt>
                  <dd className="font-medium text-slate-900">
                    {selected.assignedStaffName}
                  </dd>
                </div>
              )}
              {selected.remarks && (
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Remarks</dt>
                  <dd className="font-medium text-slate-900">{selected.remarks}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}
