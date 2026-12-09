"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { DataTable, PageHeader, SearchInput, StatusBadge } from "@/components/ui";
import { INITIAL_STAFF_STUDENTS, type StaffStudentRecord } from "@/lib/mock-admin-data";

export default function StaffStudentsPage() {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<StaffStudentRecord | null>(null);

  const assigned = INITIAL_STAFF_STUDENTS.filter(
    (s) =>
      s.assignedStaffId === "staff_1" &&
      (!search ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.targetCourse.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <StaffShell>
      <PageHeader
        title="Assigned Students"
        description="View student contact details and admission targets assigned to you."
        breadcrumbs={[{ label: "Staff Portal", href: "/staff" }, { label: "Students" }]}
      />

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search assigned students..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        data={assigned}
        rowKey={(r) => r.id}
        columns={[
          {
            key: "name",
            header: "Student",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.name}</p>
                <p className="text-xs text-slate-500">{r.email}</p>
              </div>
            ),
          },
          { key: "phone", header: "Phone", render: (r) => r.phone },
          { key: "college", header: "Target College", render: (r) => r.targetCollege },
          {
            key: "status",
            header: "Application",
            render: (r) => <StatusBadge status={r.applicationStatus} />,
          },
          {
            key: "actions",
            header: "Actions",
            render: (r) => (
              <button
                type="button"
                onClick={() => setSelected(r)}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Student Details
              </button>
            ),
          },
        ]}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{selected.name}</h3>
                <p className="text-xs text-slate-500">{selected.email}</p>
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
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-medium text-slate-900">{selected.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Follow-Up</dt>
                <dd className="font-medium text-slate-900">{selected.lastFollowUp}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Target Program</dt>
                <dd className="font-medium text-slate-900">
                  {selected.targetCourse} &mdash; {selected.targetCollege}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </StaffShell>
  );
}

