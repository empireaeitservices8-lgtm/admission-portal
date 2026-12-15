"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserCheck, Users } from "lucide-react";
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
import { ApiClientError, usersApi } from "@/lib/api-client";
import type { AuthUser } from "@/types/auth";

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function SuperAdminStudentsPage() {
  const { showToast } = useToast();
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [totalRegistered, setTotalRegistered] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, allRes, activeRes] = await Promise.all([
        usersApi.list({
          role: "STUDENT",
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(statusFilter === "ACTIVE"
            ? { isActive: true }
            : statusFilter === "INACTIVE"
              ? { isActive: false }
              : {}),
          page,
          limit: 10,
        }),
        usersApi.list({ role: "STUDENT", limit: 1 }),
        usersApi.list({ role: "STUDENT", isActive: true, limit: 1 }),
      ]);
      setStudents(listRes.data);
      setTotalPages(listRes.pagination.totalPages);
      setTotal(listRes.pagination.total);
      setTotalRegistered(allRes.pagination.total);
      setActiveCount(activeRes.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load registered students",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, showToast]);

  useEffect(() => {
    void fetchStudents();
  }, [fetchStudents]);

  return (
    <SuperAdminShell>
      <PageHeader
        title="Registered Students"
        description="View all students registered on the SeatBlock platform."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Registered Students" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Total Registered Students"
          value={totalRegistered}
          icon={Users}
          accent="blue"
        />
        <StatCard
          label="Active Students"
          value={activeCount}
          icon={UserCheck}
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
          placeholder="Search student by name, email, or phone..."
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
            { label: "Inactive", value: "INACTIVE" },
          ]}
        />
      </div>

      <DataTable
        loading={loading}
        data={students}
        rowKey={(r) => r.id}
        emptyTitle="No registered students found"
        emptyDescription="Students who register on the mobile app or portal will appear here."
        columns={[
          {
            key: "name",
            header: "Student Name",
            render: (r) => (
              <span className="font-medium text-slate-900">{r.fullName}</span>
            ),
          },
          {
            key: "email",
            header: "Email",
            render: (r) => r.email,
          },
          {
            key: "phone",
            header: "Phone",
            render: (r) => r.phone ?? "—",
          },
          {
            key: "status",
            header: "Status",
            render: (r) => (
              <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />
            ),
          },
          {
            key: "createdAt",
            header: "Registered On",
            render: (r) => formatDate(r.createdAt),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />
    </SuperAdminShell>
  );
}
