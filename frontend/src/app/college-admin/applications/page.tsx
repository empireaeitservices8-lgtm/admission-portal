"use client";

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  ConfirmDialog,
  DataTable,
  FilterDropdown,
  PageHeader,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_APPLICATIONS, type ApplicationRecord } from "@/lib/mock-admin-data";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function CollegeAdminApplicationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const collegeId = user?.college?.id ?? "col_1";

  const [apps, setApps] = useState<ApplicationRecord[]>(
    INITIAL_APPLICATIONS.filter((a) => a.collegeId === collegeId)
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<ApplicationRecord | null>(null);
  const [decision, setDecision] = useState<{
    app: ApplicationRecord;
    status: "APPROVED" | "REJECTED";
  } | null>(null);

  const filtered = useMemo(
    () =>
      apps.filter(
        (a) =>
          (!search ||
            a.studentName.toLowerCase().includes(search.toLowerCase()) ||
            a.applicationNumber.toLowerCase().includes(search.toLowerCase())) &&
          (!statusFilter || a.status === statusFilter)
      ),
    [apps, search, statusFilter]
  );

  function applyDecision() {
    if (!decision) return;
    setApps((prev) =>
      prev.map((a) =>
        a.id === decision.app.id ? { ...a, status: decision.status } : a
      )
    );
    showToast({
      type: "success",
      title: `Application ${decision.status.toLowerCase()}`,
      message: decision.app.applicationNumber,
    });
    setDecision(null);
    setSelected(null);
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Student Applications"
        description="Review, inspect details, and approve or reject applications for your college."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Applications" },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search student or application #..."
          className="w-full sm:w-80"
        />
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

      <DataTable
        data={filtered}
        rowKey={(r) => r.id}
        columns={[
          { key: "num", header: "Application #", render: (r) => r.applicationNumber },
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
          { key: "course", header: "Course", render: (r) => r.courseName },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: "actions",
            header: "Actions",
            render: (r) => (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelected(r)}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => setDecision({ app: r, status: "APPROVED" })}
                  className="text-xs font-medium text-emerald-600 hover:underline"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => setDecision({ app: r, status: "REJECTED" })}
                  className="text-xs font-medium text-rose-600 hover:underline"
                >
                  Reject
                </button>
              </div>
            ),
          },
        ]}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {selected.studentName}
                </h3>
                <p className="text-xs text-slate-500">{selected.applicationNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">{selected.courseName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
              {CONSULTANCY_ENABLED && (
                <div>
                  <dt className="text-xs text-slate-500">Consultancy</dt>
                  <dd className="font-medium text-slate-900">
                    {selected.consultancyName ?? "Direct Applicant"}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Submitted</dt>
                <dd className="font-medium text-slate-900">{selected.submittedAt}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(decision)}
        title={
          decision?.status === "APPROVED"
            ? "Approve Application"
            : "Reject Application"
        }
        description={`Confirm ${decision?.status.toLowerCase()} for ${
          decision?.app.studentName ?? ""
        } (${decision?.app.applicationNumber ?? ""})?`}
        confirmLabel={decision?.status === "APPROVED" ? "Approve" : "Reject"}
        variant={decision?.status === "APPROVED" ? "primary" : "danger"}
        onConfirm={applyDecision}
        onCancel={() => setDecision(null)}
      />
    </CollegeAdminShell>
  );
}

