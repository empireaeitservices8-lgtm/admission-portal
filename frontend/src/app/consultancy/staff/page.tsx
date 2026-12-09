"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import {
  ConfirmDialog,
  DataTable,
  FormInput,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { ApiClientError, usersApi } from "@/lib/api-client";
import type { AuthUser } from "@/types/auth";

export default function ConsultancyStaffPage() {
  const { showToast } = useToast();
  const [staff, setStaff] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    designation: "Admission Counselor",
    password: "",
  });

  const [confirmTarget, setConfirmTarget] = useState<AuthUser | null>(null);
  const [toggling, setToggling] = useState(false);

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await usersApi.list({
        role: "CONSULTANCY_STAFF",
        ...(search ? { search } : {}),
        page,
        limit: 10,
      });
      setStaff(res.data);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load staff",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, showToast]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    try {
      await usersApi.createConsultancyStaff({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone || undefined,
        designation: form.designation,
        password: form.password,
      });
      showToast({
        type: "success",
        title: "Staff invited",
        message: `${form.fullName} added to your consultancy.`,
      });
      setInviteOpen(false);
      setForm({
        fullName: "",
        email: "",
        phone: "",
        designation: "Admission Counselor",
        password: "",
      });
      void fetchStaff();
    } catch (err) {
      showToast({
        type: "error",
        title: "Invite failed",
        message: err instanceof ApiClientError ? err.message : "Could not invite staff",
      });
    } finally {
      setInviting(false);
    }
  }

  async function handleToggle() {
    if (!confirmTarget) return;
    setToggling(true);
    try {
      await usersApi.updateStatus(confirmTarget.id, {
        isActive: !confirmTarget.isActive,
      });
      showToast({
        type: "success",
        title: confirmTarget.isActive ? "Staff deactivated" : "Staff activated",
      });
      setConfirmTarget(null);
      void fetchStaff();
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : "Could not update status",
      });
    } finally {
      setToggling(false);
    }
  }

  return (
    <ConsultancyShell>
      <PageHeader
        title="Staff Management"
        description="Invite counselors and activate or deactivate staff within your consultancy."
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Staff Management" },
        ]}
        actions={
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add / Invite Staff
          </button>
        }
      />

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search staff by name or email..."
          className="w-full sm:w-80"
        />
      </div>

      <DataTable
        loading={loading}
        data={staff}
        rowKey={(r) => r.id}
        columns={[
          {
            key: "name",
            header: "Staff Member",
            render: (r) => (
              <div>
                <p className="font-medium text-slate-900">{r.fullName}</p>
                <p className="text-xs text-slate-500">{r.email}</p>
              </div>
            ),
          },
          { key: "phone", header: "Phone", render: (r) => r.phone ?? "-" },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />,
          },
          {
            key: "actions",
            header: "Actions",
            render: (r) => (
              <button
                type="button"
                onClick={() => setConfirmTarget(r)}
                className={`text-xs font-medium hover:underline ${
                  r.isActive ? "text-rose-600" : "text-emerald-600"
                }`}
              >
                {r.isActive ? "Deactivate" : "Activate"}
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

      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                Add / Invite Consultancy Staff
              </h3>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="space-y-4">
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
                label="Designation"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                required
              />
              <FormInput
                label="Initial Password"
                type="password"
                hint="Min 8 chars with uppercase, lowercase, and number"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {inviting ? "Creating..." : "Invite Staff"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.isActive ? "Deactivate Staff" : "Activate Staff"}
        description={`Are you sure you want to ${
          confirmTarget?.isActive ? "deactivate" : "activate"
        } ${confirmTarget?.fullName ?? ""}?`}
        confirmLabel={confirmTarget?.isActive ? "Deactivate" : "Activate"}
        variant={confirmTarget?.isActive ? "danger" : "primary"}
        loading={toggling}
        onConfirm={() => void handleToggle()}
        onCancel={() => setConfirmTarget(null)}
      />
    </ConsultancyShell>
  );
}

