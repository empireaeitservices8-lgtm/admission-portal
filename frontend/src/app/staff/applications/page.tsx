"use client";

import React, { useState } from "react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import {
  DataTable,
  FormInput,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { INITIAL_STAFF_STUDENTS, type StaffStudentRecord } from "@/lib/mock-admin-data";

export default function StaffApplicationsPage() {
  const { showToast } = useToast();
  const [students, setStudents] = useState<StaffStudentRecord[]>(
    INITIAL_STAFF_STUDENTS.filter((s) => s.assignedStaffId === "staff_1")
  );
  const [activeStudent, setActiveStudent] = useState<StaffStudentRecord | null>(
    students[0] ?? null
  );
  const [noteInput, setNoteInput] = useState("");

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStudent || !noteInput.trim()) return;
    const updatedNotes = [noteInput.trim(), ...activeStudent.notes];
    setStudents((prev) =>
      prev.map((s) =>
        s.id === activeStudent.id
          ? { ...s, notes: updatedNotes, lastFollowUp: "2026-12-08" }
          : s
      )
    );
    setActiveStudent({ ...activeStudent, notes: updatedNotes });
    setNoteInput("");
    showToast({ type: "success", title: "Follow-up note saved" });
  }

  return (
    <StaffShell>
      <PageHeader
        title="Application Assistance & Follow-Up Notes"
        description="Track assigned student applications and record counseling follow-ups."
        breadcrumbs={[
          { label: "Staff Portal", href: "/staff" },
          { label: "Applications" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DataTable
            data={students}
            rowKey={(r) => r.id}
            onRowClick={(r) => setActiveStudent(r)}
            columns={[
              { key: "name", header: "Student", render: (r) => r.name },
              { key: "course", header: "Course", render: (r) => r.targetCourse },
              {
                key: "status",
                header: "Application",
                render: (r) => <StatusBadge status={r.applicationStatus} />,
              },
              { key: "followUp", header: "Last Follow-Up", render: (r) => r.lastFollowUp },
            ]}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          {activeStudent ? (
            <>
              <h3 className="text-base font-semibold text-slate-900">
                Follow-Up Notes: {activeStudent.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{activeStudent.targetCourse}</p>

              <form onSubmit={handleAddNote} className="mt-4 space-y-3">
                <FormInput
                  label="New Follow-Up Note"
                  placeholder="Call summary or next action..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Save Note
                </button>
              </form>

              <ul className="mt-5 space-y-2.5">
                {activeStudent.notes.map((n, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700"
                  >
                    {n}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a student to view notes.</p>
          )}
        </div>
      </div>
    </StaffShell>
  );
}

