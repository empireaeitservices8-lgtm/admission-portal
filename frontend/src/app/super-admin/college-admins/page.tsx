"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Plus, X, XCircle } from "lucide-react";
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

  const [confirmAction, setConfirmAction] = useState<{
    admin: AuthUser;
    mode: "approve" | "reject" | "deactivate";
  } | null>(null);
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

  async function handleConfirmAction() {
    if (!confirmAction) return;
    setToggling(true);
    const { admin, mode } = confirmAction;
    const primaryCollege = admin.managedColleges?.[0];

    try {
      if (mode === "approve") {
        if (primaryCollege && primaryCollege.isActive === false) {
          await collegesApi.approve(primaryCollege.id, { approved: true });
        } else {
          await usersApi.updateStatus(admin.id, { isActive: true });
        }
        showToast({
          type: "success",
          title: "College Admin approved",
          message: primaryCollege
            ? `${admin.fullName} and ${primaryCollege.name} are now active.`
            : `${admin.fullName} can now sign in.`,
        });
      } else if (mode === "reject") {
        if (primaryCollege) {
          await collegesApi.approve(primaryCollege.id, {
            approved: false,
            reason: "Rejected by Super Admin",
          });
        } else {
          await usersApi.updateStatus(admin.id, {
            isActive: false,
            reason: "Rejected by Super Admin",
          });
        }
        showToast({
          type: "success",
          title: "Registration rejected",
          message: `${admin.fullName} remains blocked from signing in.`,
        });
      } else {
        await usersApi.updateStatus(admin.id, { isActive: false });
        showToast({
          type: "success",
          title: "College Admin deactivated",
          message: `${admin.fullName} has been deactivated.`,
        });
      }
      setConfirmAction(null);
      window.dispatchEvent(new Event("superadmin:notifications-updated"));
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
            { label: "Approved / Active", value: "ACTIVE" },
            { label: "Pending / Inactive", value: "INACTIVE" },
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
              row.managedColleges && row.managedColleges.length > 0 ? (
                <div>
                  <p className="font-medium text-slate-900">
                    {row.managedColleges.map((c) => c.name).join(", ")}
                  </p>
                  <p className="text-xs text-slate-500">
                    {row.managedColleges
                      .map(
                        (c) =>
                          `${c.code}${c.isActive === false ? " • Pending Approval" : ""}`
                      )
                      .join(", ")}
                  </p>
                </div>
              ) : (
                <span className="text-slate-400">Unassigned</span>
              ),
          },
          {
            key: "status",
            header: "Status",
            render: (row) => {
              if (row.isActive) {
                return <StatusBadge status="ACTIVE" label="Active" />;
              }
              const isPending =
                !row.lastLoginAt ||
                row.managedColleges?.some((c) => c.isActive === false);
              return (
                <StatusBadge
                  status={isPending ? "PENDING" : "INACTIVE"}
                  label={isPending ? "Pending Approval" : "Deactivated"}
                />
              );
            },
          },
          {
            key: "createdAt",
            header: "Created",
            render: (row) => new Date(row.createdAt).toLocaleDateString(),
          },
          {
            key: "actions",
            header: "Actions",
            render: (row) =>
              !row.isActive ? (
                <div className="flex flex-nowrap items-center gap-1.5">
                  <button
                    type="button"
                    title="Approve College Admin"
                    aria-label={`Approve ${row.fullName}`}
                    onClick={() => setConfirmAction({ admin: row, mode: "approve" })}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Reject Registration"
                    aria-label={`Reject ${row.fullName}`}
                    onClick={() => setConfirmAction({ admin: row, mode: "reject" })}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100"
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  title="Deactivate College Admin"
                  aria-label={`Deactivate ${row.fullName}`}
                  onClick={() => setConfirmAction({ admin: row, mode: "deactivate" })}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100"
                >
                  <Ban className="h-4 w-4" />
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
        open={Boolean(confirmAction)}
        title={
          confirmAction?.mode === "approve"
            ? "Approve College Admin"
            : confirmAction?.mode === "reject"
              ? "Reject College Registration"
              : "Deactivate College Admin"
        }
        description={
          confirmAction?.mode === "approve"
            ? `Approve ${confirmAction.admin.fullName}${
                confirmAction.admin.managedColleges?.[0]
                  ? ` and activate ${confirmAction.admin.managedColleges[0].name}`
                  : ""
              } so they can access the College Portal?`
            : confirmAction?.mode === "reject"
              ? `Reject ${confirmAction?.admin.fullName ?? ""}${
                  confirmAction?.admin.managedColleges?.[0]
                    ? ` (${confirmAction.admin.managedColleges[0].name})`
                    : ""
                }? They will remain blocked from signing in.`
              : `Deactivate ${confirmAction?.admin.fullName ?? ""}? Their active sessions will be revoked immediately.`
        }
        confirmLabel={
          confirmAction?.mode === "approve"
            ? "Approve"
            : confirmAction?.mode === "reject"
              ? "Reject"
              : "Deactivate"
        }
        variant={confirmAction?.mode === "approve" ? "primary" : "danger"}
        loading={toggling}
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setConfirmAction(null)}
      />
    </SuperAdminShell>
  );
}

