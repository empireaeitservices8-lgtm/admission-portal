"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  ConfirmDialog,
  DataTable,
  FilterDropdown,
  FormInput,
  PageHeader,
  Pagination,
  SearchableSelect,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { ApiClientError, collegesApi, usersApi, type CollegeItem } from "@/lib/api-client";
import type { AuthUser } from "@/types/auth";

export default function SuperAdminCollegeAdminsPage() {
  const { showToast } = useToast();
  const [admins, setAdmins] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [collegeLoading, setCollegeLoading] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    collegeId: "",
  });

  const [confirmTarget, setConfirmTarget] = useState<AuthUser | null>(null);
  const [toggling, setToggling] = useState(false);

  const fetchAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const res = await usersApi.list({
        role: "COLLEGE_ADMIN",
        ...(statusFilter ? { isActive: statusFilter === "ACTIVE" } : {}),
        ...(search ? { search } : {}),
        page,
        limit: 10,
      });
      setAdmins(res.data);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load College Admins",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, showToast]);

  const searchColleges = useCallback(async (q: string) => {
    setCollegeLoading(true);
    try {
      const res = await collegesApi.list({ ...(q ? { search: q } : {}), limit: 30 });
      setColleges(res.data);
    } catch {
      // Ignore transient search error
    } finally {
      setCollegeLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAdmins();
  }, [fetchAdmins]);

  useEffect(() => {
    void searchColleges("");
  }, [searchColleges]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await usersApi.createCollegeAdmin({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone || undefined,
        password: form.password,
        ...(form.collegeId ? { collegeId: form.collegeId } : {}),
      });
      showToast({
        type: "success",
        title: "College Admin created",
        message: `${form.fullName} can now log in.`,
      });
      setCreateOpen(false);
      setForm({ fullName: "", email: "", phone: "", password: "", collegeId: "" });
      void fetchAdmins();
    } catch (err) {
      showToast({
        type: "error",
        title: "Creation failed",
        message: err instanceof ApiClientError ? err.message : "Could not create admin",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus() {
    if (!confirmTarget) return;
    setToggling(true);
    try {
      await usersApi.updateStatus(confirmTarget.id, {
        isActive: !confirmTarget.isActive,
      });
      showToast({
        type: "success",
        title: confirmTarget.isActive ? "Admin deactivated" : "Admin activated",
      });
      setConfirmTarget(null);
      void fetchAdmins();
    } catch (err) {
      showToast({
        type: "error",
        title: "Action failed",
        message: err instanceof ApiClientError ? err.message : "Could not update status",
      });
    } finally {
      setToggling(false);
    }
  }

  return (
    <SuperAdminShell>
      <PageHeader
        title="College Admin Management"
        description="Provision and manage College Admin accounts across institutions."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "College Admins" },
        ]}
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Create College Admin
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search by name, email, or phone..."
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
        data={admins}
        rowKey={(row) => row.id}
        columns={[
          {
            key: "name",
            header: "Administrator",
            render: (row) => (
              <div>
                <p className="font-medium text-slate-900">{row.fullName}</p>
                <p className="text-xs text-slate-500">{row.email}</p>
              </div>
            ),
          },
          { key: "phone", header: "Phone", render: (row) => row.phone ?? "-" },
          {
            key: "college",
            header: "Assigned College",
            render: (row) =>
              row.managedColleges && row.managedColleges.length > 0
                ? row.managedColleges.map((c) => c.name).join(", ")
                : "Unassigned",
          },
          {
            key: "status",
            header: "Status",
            render: (row) => (
              <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />
            ),
          },
          {
            key: "createdAt",
            header: "Created",
            render: (row) => new Date(row.createdAt).toLocaleDateString(),
          },
          {
            key: "actions",
            header: "Actions",
            render: (row) => (
              <button
                type="button"
                onClick={() => setConfirmTarget(row)}
                className={`text-xs font-medium hover:underline ${
                  row.isActive ? "text-rose-600" : "text-emerald-600"
                }`}
              >
                {row.isActive ? "Deactivate" : "Activate"}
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

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Create College Admin</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <FormInput
                label="Full Name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
              <FormInput
                label="Email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
              <FormInput
                label="Phone (Optional)"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <FormInput
                label="Temporary Password"
                type="password"
                hint="Min 8 chars with uppercase, lowercase, and number"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
              <SearchableSelect
                label="Assign College (Optional)"
                value={form.collegeId}
                onChange={(val) => setForm({ ...form, collegeId: val })}
                onSearchChange={searchColleges}
                loading={collegeLoading}
                placeholder="Unassigned — search college to link..."
                options={[
                  { label: "Unassigned (No college)", value: "" },
                  ...colleges.map((c) => ({
                    label: c.name,
                    sublabel: `${c.code} • ${c.city}`,
                    value: c.id,
                  })),
                ]}
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.isActive ? "Deactivate College Admin" : "Activate College Admin"}
        description={`Are you sure you want to ${
          confirmTarget?.isActive ? "deactivate" : "activate"
        } ${confirmTarget?.fullName ?? ""}?`}
        confirmLabel={confirmTarget?.isActive ? "Deactivate" : "Activate"}
        variant={confirmTarget?.isActive ? "danger" : "primary"}
        loading={toggling}
        onConfirm={() => void handleToggleStatus()}
        onCancel={() => setConfirmTarget(null)}
      />
    </SuperAdminShell>
  );
}

