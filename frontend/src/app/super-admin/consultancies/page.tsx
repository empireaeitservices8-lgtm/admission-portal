"use client";

import React, { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  ConfirmDialog,
  DataTable,
  FeatureDisabledNotice,
  FilterDropdown,
  PageHeader,
  Pagination,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { ApiClientError, usersApi } from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";
import type { AuthUser } from "@/types/auth";

interface ConsultancyItem {
  id: string;
  name: string;
  code: string;
  registrationNo: string | null;
  email: string;
  phone: string;
  city: string;
  state: string;
  isActive: boolean;
  createdAt: string;
  staff: Array<{
    id: string;
    designation: string;
    isActive: boolean;
    user: {
      id: string;
      fullName: string;
      email: string;
      phone: string | null;
      role: string;
      isActive: boolean;
    };
  }>;
}

export default function SuperAdminConsultanciesPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<"consultancies" | "staff">("consultancies");
  const [consultancies, setConsultancies] = useState<ConsultancyItem[]>([]);
  const [staffList, setStaffList] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [selected, setSelected] = useState<ConsultancyItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    consultancy: ConsultancyItem;
    approved: boolean;
    mode: "approve" | "reject" | "suspend";
  } | null>(null);
  const [processing, setProcessing] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "consultancies") {
        const res = await usersApi.listConsultancies({
          ...(statusFilter ? { isActive: statusFilter === "ACTIVE" } : {}),
          page,
          limit: 10,
        });
        setConsultancies(res.data);
        setTotalPages(res.pagination.totalPages);
      } else {
        const res = await usersApi.list({
          role: "CONSULTANCY_STAFF",
          page,
          limit: 10,
        });
        setStaffList(res.data);
        setTotalPages(res.pagination.totalPages);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Load failed",
        message: err instanceof ApiClientError ? err.message : "Could not fetch records",
      });
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, page, showToast]);

  useEffect(() => {
    if (!CONSULTANCY_ENABLED) return;
    void fetchData();
  }, [fetchData]);

  if (!CONSULTANCY_ENABLED) {
    return (
      <SuperAdminShell>
        <FeatureDisabledNotice
          title="Consultancies Module Disabled"
          description="Consultancy management is currently disabled on this platform."
          backHref="/super-admin"
          backLabel="Back to Super Admin Overview"
        />
      </SuperAdminShell>
    );
  }

  async function handleApproval() {
    if (!confirmAction) return;
    setProcessing(true);
    try {
      await usersApi.approveConsultancy(confirmAction.consultancy.id, {
        approved: confirmAction.approved,
      });
      const actionTitle =
        confirmAction.mode === "approve"
          ? "Consultancy approved"
          : confirmAction.mode === "reject"
            ? "Consultancy rejected / blocked"
            : "Consultancy suspended";
      showToast({
        type: "success",
        title: actionTitle,
        message: confirmAction.consultancy.name,
      });
      setConfirmAction(null);
      setSelected(null);
      window.dispatchEvent(new Event("superadmin:notifications-updated"));
      void fetchData();
    } catch (err) {
      showToast({
        type: "error",
        title: "Approval update failed",
        message: err instanceof ApiClientError ? err.message : "Could not update consultancy",
      });
    } finally {
      setProcessing(false);
    }
  }

  return (
    <SuperAdminShell>
      <PageHeader
        title="Consultancies & Staff Overview"
        description="Approve or reject consultancy registrations and monitor consultancy staff."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Consultancies" },
        ]}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setTab("consultancies");
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
              tab === "consultancies"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Consultancies
          </button>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setTab("staff");
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
              tab === "staff"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Consultancy Staff Overview
          </button>
        </div>

        {tab === "consultancies" && (
          <FilterDropdown
            label="Approval"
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
        )}
      </div>

      {tab === "consultancies" ? (
        <DataTable
          loading={loading}
          data={consultancies}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "name",
              header: "Consultancy",
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-500">{r.code}</p>
                </div>
              ),
            },
            { key: "contact", header: "Contact", render: (r) => r.email },
            { key: "location", header: "City / State", render: (r) => `${r.city}, ${r.state}` },
            {
              key: "status",
              header: "Status",
              render: (r) => (
                <StatusBadge
                  status={r.isActive ? "APPROVED" : "PENDING"}
                  label={r.isActive ? "Approved" : "Pending Approval"}
                />
              ),
            },
            {
              key: "actions",
              header: "Actions",
              render: (r) => (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelected(r)}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Details
                  </button>
                  {!r.isActive ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            consultancy: r,
                            approved: true,
                            mode: "approve",
                          })
                        }
                        className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            consultancy: r,
                            approved: false,
                            mode: "reject",
                          })
                        }
                        className="rounded-md bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Reject / Block
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          consultancy: r,
                          approved: false,
                          mode: "suspend",
                        })
                      }
                      className="rounded-md bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          loading={loading}
          data={staffList}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "staff",
              header: "Staff Member",
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.fullName}</p>
                  <p className="text-xs text-slate-500">{r.email}</p>
                </div>
              ),
            },
            {
              key: "consultancy",
              header: "Consultancy",
              render: (r) => {
                const c = r.consultancyStaff?.[0]?.consultancy;
                if (!c) return <span className="text-slate-400">-</span>;
                return (
                  <div>
                    <p className="font-medium text-slate-800">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {c.code}
                      {!c.isActive ? " • Suspended" : ""}
                    </p>
                  </div>
                );
              },
            },
            { key: "phone", header: "Phone", render: (r) => r.phone ?? "-" },
            {
              key: "status",
              header: "Status",
              render: (r) => (
                <StatusBadge
                  status={r.isActive ? "ACTIVE" : "SUSPENDED"}
                  label={r.isActive ? "Active" : "Suspended"}
                />
              ),
            },
            {
              key: "createdAt",
              header: "Joined",
              render: (r) => new Date(r.createdAt).toLocaleDateString(),
            },
          ]}
        />
      )}

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{selected.name}</h3>
                <p className="text-xs text-slate-500">Code: {selected.code}</p>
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
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="font-medium text-slate-900">{selected.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-medium text-slate-900">{selected.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Registration No</dt>
                <dd className="font-medium text-slate-900">
                  {selected.registrationNo ?? "Not provided"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Staff Count</dt>
                <dd className="font-medium text-slate-900">{selected.staff.length}</dd>
              </div>
            </dl>
            {selected.staff.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Team Members ({selected.staff.length})
                </p>
                <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {selected.staff.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">
                          {member.user.fullName}
                        </p>
                        <p className="truncate text-slate-500">
                          {member.user.email} • {member.designation}
                        </p>
                      </div>
                      <StatusBadge
                        status={member.user.isActive ? "ACTIVE" : "SUSPENDED"}
                        label={member.user.isActive ? "Active" : "Suspended"}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-6 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
              {!selected.isActive ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        consultancy: selected,
                        approved: false,
                        mode: "reject",
                      })
                    }
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    Reject / Block
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        consultancy: selected,
                        approved: true,
                        mode: "approve",
                      })
                    }
                    className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    Approve Consultancy
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      consultancy: selected,
                      approved: false,
                      mode: "suspend",
                    })
                  }
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
                >
                  Suspend Consultancy
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.mode === "approve"
            ? "Approve Consultancy"
            : confirmAction?.mode === "reject"
              ? "Reject / Block Consultancy"
              : "Suspend Consultancy"
        }
        description={
          confirmAction?.mode === "approve"
            ? `Approve ${confirmAction.consultancy.name} so its admin and active staff can sign in?`
            : confirmAction?.mode === "reject"
              ? `Reject and block ${confirmAction?.consultancy.name ?? ""}? Its admin and all staff accounts will remain blocked from signing in.`
              : `Suspend ${confirmAction?.consultancy.name ?? ""}? Its consultancy admin and all staff accounts will be suspended and active sessions revoked immediately.`
        }
        confirmLabel={
          confirmAction?.mode === "approve"
            ? "Approve"
            : confirmAction?.mode === "reject"
              ? "Reject / Block"
              : "Suspend"
        }
        variant={confirmAction?.approved ? "primary" : "danger"}
        loading={processing}
        onConfirm={() => void handleApproval()}
        onCancel={() => setConfirmAction(null)}
      />
    </SuperAdminShell>
  );
}

