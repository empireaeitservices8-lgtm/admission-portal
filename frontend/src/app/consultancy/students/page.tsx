"use client";

import React, { useState } from "react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import {
  DataTable,
  FormSelect,
  PageHeader,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { INITIAL_STAFF_STUDENTS, type StaffStudentRecord } from "@/lib/mock-admin-data";

const STAFF_OPTIONS = [
  { label: "Rohan Verma (Senior Counselor)", value: "Rohan Verma" },
  { label: "Ananya Rao (Admissions Advisor)", value: "Ananya Rao" },
];

export default function ConsultancyStudentsPage() {
  const { showToast } = useToast();
  const [students, setStudents] = useState<StaffStudentRecord[]>(INITIAL_STAFF_STUDENTS);
  const [search, setSearch] = useState("");
  const [assignModal, setAssignModal] = useState<StaffStudentRecord | null>(null);
  const [selectedStaff, setSelectedStaff] = useState("Rohan Verma");

  const filtered = students.filter(
    (s) =>
      !search ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.targetCollege.toLowerCase().includes(search.toLowerCase())
  );

  function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModal) return;
    setStudents((prev) =>
      prev.map((s) =>
        s.id === assignModal.id ? { ...s, assignedStaffName: selectedStaff } : s
      )
    );
    showToast({
      type: "success",
      title: "Student reassigned",
      message: `${assignModal.name} assigned to ${selectedStaff}`,
    });
    setAssignModal(null);
  }

  return (
    <ConsultancyShell>
      <PageHeader
        title="Student Management & Assignments"
        description="Assign and reassign students to your consultancy staff counselors."
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Students" },
        ]}
      />

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search student or college..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        data={filtered}
        rowKey={(r) => r.id}
        columns={[
          {
            key: "student",
            header: "Student",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.name}</p>
                <p className="text-xs text-slate-500">{r.email}</p>
              </div>
            ),
          },
          { key: "course", header: "Target Course", render: (r) => r.targetCourse },
          { key: "staff", header: "Assigned Staff", render: (r) => r.assignedStaffName },
          {
            key: "appStatus",
            header: "Application",
            render: (r) => <StatusBadge status={r.applicationStatus} />,
          },
          {
            key: "actions",
            header: "Actions",
            render: (r) => (
              <button
                type="button"
                onClick={() => {
                  setSelectedStaff(r.assignedStaffName);
                  setAssignModal(r);
                }}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Assign / Reassign
              </button>
            ),
          },
        ]}
      />

      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Assign {assignModal.name}
            </h3>
            <form onSubmit={handleReassign} className="mt-4 space-y-4">
              <FormSelect
                label="Counselor"
                value={selectedStaff}
                onChange={(e) => setSelectedStaff(e.target.value)}
                options={STAFF_OPTIONS}
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Save Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ConsultancyShell>
  );
}

