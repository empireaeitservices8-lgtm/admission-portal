"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import {
  DataTable,
  FormSelect,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  applicationsApi,
  usersApi,
  type ApplicationItem,
} from "@/lib/api-client";

export default function ConsultancyStudentsPage() {
  const { showToast } = useToast();
  const [students, setStudents] = useState<ApplicationItem[]>([]);
  const [staffOptions, setStaffOptions] = useState<Array<{ label: string; value: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [assignModal, setAssignModal] = useState<ApplicationItem | null>(null);
  const [selectedStaffUserId, setSelectedStaffUserId] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await applicationsApi.list({
        ...(search ? { search } : {}),
        page,
        limit: 10,
      });
      setStudents(res.data.items);
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load students",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, showToast]);

  useEffect(() => {
    void fetchStudents();
  }, [fetchStudents]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await usersApi.list({
          role: "CONSULTANCY_STAFF",
          isActive: true,
          limit: 100,
        });
        setStaffOptions(
          res.data.map((member) => ({
            label: `${member.fullName} (${member.email})`,
            value: member.id,
          }))
        );
      } catch {
        setStaffOptions([]);
      }
    })();
  }, []);

  async function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModal || !selectedStaffUserId) return;
    setSaving(true);
    try {
      const res = await applicationsApi.assignCounselor(assignModal.id, {
        staffUserId: selectedStaffUserId,
      });
      showToast({
        type: "success",
        title: "Student reassigned",
        message: `${assignModal.studentName} assigned to ${res.data.assignedStaffName ?? "counselor"}`,
      });
      setAssignModal(null);
      void fetchStudents();
    } catch (err) {
      showToast({
        type: "error",
        title: "Assignment failed",
        message: err instanceof ApiClientError ? err.message : "Could not assign counselor",
      });
    } finally {
      setSaving(false);
    }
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
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search student or college..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        loading={loading}
        data={students}
        rowKey={(r) => r.id}
        emptyTitle="No students found"
        emptyDescription="Students applying through your consultancy will appear here."
        columns={[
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
          { key: "course", header: "Target Course", render: (r) => r.courseName },
          {
            key: "staff",
            header: "Assigned Staff",
            render: (r) => r.assignedStaffName ?? "Unassigned",
          },
          {
            key: "appStatus",
            header: "Application",
            render: (r) => <StatusBadge status={r.status} />,
          },
          {
            key: "actions",
            header: "Actions",
            render: (r) => (
              <button
                type="button"
                disabled={staffOptions.length === 0}
                onClick={() => {
                  setSelectedStaffUserId(
                    r.assignedStaffUserId ?? staffOptions[0]?.value ?? ""
                  );
                  setAssignModal(r);
                }}
                className="text-xs font-medium text-blue-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                Assign / Reassign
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

      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Assign {assignModal.studentName}
            </h3>
            <form onSubmit={handleReassign} className="mt-4 space-y-4">
              <FormSelect
                label="Counselor"
                placeholder="Select an active counselor"
                value={selectedStaffUserId}
                onChange={(e) => setSelectedStaffUserId(e.target.value)}
                options={staffOptions}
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
                  disabled={saving || !selectedStaffUserId}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ConsultancyShell>
  );
}
