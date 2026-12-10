"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, FileText, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import { INITIAL_APPLICATIONS, type ApplicationRecord } from "@/lib/mock-admin-data";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const PROGRESS_STEPS: Array<{ key: ApplicationRecord["status"]; label: string }> = [
  { key: "SUBMITTED", label: "Submitted" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "APPROVED", label: "Approved" },
  { key: "ENROLLED", label: "Enrolled" },
];

function getStepIndex(status: ApplicationRecord["status"]): number {
  const idx = PROGRESS_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export default function SuperAdminApplicationsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [selected, setSelected] = useState<ApplicationRecord | null>(null);

  const filtered = useMemo(() => {
    return INITIAL_APPLICATIONS.filter((a) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        a.studentName.toLowerCase().includes(q) ||
        a.applicationNumber.toLowerCase().includes(q) ||
        a.collegeName.toLowerCase().includes(q) ||
        a.courseName.toLowerCase().includes(q);
      const matchesStatus = !statusFilter || a.status === statusFilter;
      const matchesSource =
        !sourceFilter ||
        (sourceFilter === "DIRECT" ? !a.consultancyName : Boolean(a.consultancyName));
      return matchesSearch && matchesStatus && matchesSource;
    });
  }, [search, statusFilter, sourceFilter]);

  const underReviewCount = INITIAL_APPLICATIONS.filter(
    (a) => a.status === "SUBMITTED" || a.status === "UNDER_REVIEW"
  ).length;
  const approvedCount = INITIAL_APPLICATIONS.filter(
    (a) => a.status === "APPROVED" || a.status === "ENROLLED"
  ).length;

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
          value={INITIAL_APPLICATIONS.length}
          icon={FileText}
          accent="blue"
        />
        <StatCard
          label="Pending / Under Review"
          value={underReviewCount}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Approved"
          value={approvedCount}
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search student, application #, college, or course..."
          className="w-full sm:w-80"
        />
        <div className="flex flex-wrap items-center gap-2">
          {CONSULTANCY_ENABLED && (
            <FilterDropdown
              label="Source"
              value={sourceFilter}
              onChange={setSourceFilter}
              options={[
                { label: "Direct Student", value: "DIRECT" },
                { label: "Via Consultancy", value: "CONSULTANCY" },
              ]}
            />
          )}
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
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
        data={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setSelected(r)}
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
                  render: (r: ApplicationRecord) => r.consultancyName ?? "Direct",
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
                  {selected.applicationNumber} &bull; Submitted {selected.submittedAt}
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

            {/* Visual Progress Tracker */}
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

