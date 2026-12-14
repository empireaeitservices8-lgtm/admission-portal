"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import {
  DataTable,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  applicationsApi,
  type ApplicationItem,
} from "@/lib/api-client";

export default function StaffStudentsPage() {
  const { showToast } = useToast();
  const [assigned, setAssigned] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<ApplicationItem | null>(null);

  const fetchAssigned = useCallback(async () => {
    setLoading(true);
    try {
      const res = await applicationsApi.list({
        ...(search ? { search } : {}),
        page,
        limit: 10,
      });
      setAssigned(res.data.items);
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
    void fetchAssigned();
  }, [fetchAssigned]);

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
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search assigned students..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        loading={loading}
        data={assigned}
        rowKey={(r) => r.id}
        emptyTitle="No assigned students"
        emptyDescription="Students assigned to your counselor account will appear here."
        columns={[
          {
            key: "name",
            header: "Student",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.studentName}</p>
                <p className="text-xs text-slate-500">{r.studentEmail}</p>
              </div>
            ),
          },
          { key: "phone", header: "Phone", render: (r) => r.studentPhone ?? "-" },
          { key: "college", header: "Target College", render: (r) => r.collegeName },
          {
            key: "status",
            header: "Application",
            render: (r) => <StatusBadge status={r.status} />,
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
      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {selected.studentName}
                </h3>
                <p className="text-xs text-slate-500">{selected.studentEmail}</p>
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
                <dd className="font-medium text-slate-900">
                  {selected.studentPhone ?? "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Last Follow-Up</dt>
                <dd className="font-medium text-slate-900">
                  {selected.lastFollowUpAt
                    ? new Date(selected.lastFollowUpAt).toLocaleDateString()
                    : "None yet"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Target Program</dt>
                <dd className="font-medium text-slate-900">
                  {selected.courseName} &mdash; {selected.collegeName}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </StaffShell>
  );
}
