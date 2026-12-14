"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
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

export default function ConsultancyApplicationsPage() {
  const { showToast } = useToast();
  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<ApplicationItem | null>(null);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await applicationsApi.list({
        ...(search ? { search } : {}),
        page,
        limit: 10,
      });
      setApps(res.data.items);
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
  }, [page, search, showToast]);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  return (
    <ConsultancyShell>
      <PageHeader
        title="Applications Monitoring"
        description="Track student application details and progress across partner colleges."
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Applications" },
        ]}
      />

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search student or application #..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        loading={loading}
        data={apps}
        rowKey={(r) => r.id}
        emptyTitle="No applications found"
        emptyDescription="Submitted applications linked to your consultancy will appear here."
        columns={[
          { key: "num", header: "Application #", render: (r) => r.applicationNumber },
          { key: "student", header: "Student", render: (r) => r.studentName },
          { key: "college", header: "College", render: (r) => r.collegeName },
          { key: "course", header: "Course", render: (r) => r.courseName },
          {
            key: "status",
            header: "Progress",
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
                View Details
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
                <dt className="text-xs text-slate-500">College</dt>
                <dd className="font-medium text-slate-900">{selected.collegeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">{selected.courseName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Assigned Counselor</dt>
                <dd className="font-medium text-slate-900">
                  {selected.assignedStaffName ?? "Unassigned"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </ConsultancyShell>
  );
}
