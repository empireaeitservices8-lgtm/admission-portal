"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  Users,
} from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  ConfirmDialog,
  DataTable,
  PageHeader,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  applicationsApi,
  collegesApi,
  paymentsApi,
  usersApi,
  type ApplicationItem,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";
import type { AuthUser } from "@/types/auth";

interface PendingConsultancyNotification {
  id: string;
  name: string;
  code: string;
  email: string;
  city: string;
  state: string;
  createdAt: string;
}

type PendingAction =
  | {
      kind: "college-admin";
      admin: AuthUser;
      mode: "approve" | "reject";
    }
  | {
      kind: "consultancy";
      consultancy: PendingConsultancyNotification;
      mode: "approve" | "reject";
    };

export default function SuperAdminOverviewPage() {
  const { showToast } = useToast();
  const [activeColleges, setActiveColleges] = useState(0);
  const [totalColleges, setTotalColleges] = useState(0);
  const [pendingConsultancyCount, setPendingConsultancyCount] = useState(0);
  const [pendingAdminCount, setPendingAdminCount] = useState(0);
  const [pendingAdmins, setPendingAdmins] = useState<AuthUser[]>([]);
  const [pendingConsultancies, setPendingConsultancies] = useState<
    PendingConsultancyNotification[]
  >([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalPayments, setTotalPayments] = useState(0);
  const [recentApplications, setRecentApplications] = useState<ApplicationItem[]>([]);
  const [loadingApplications, setLoadingApplications] = useState(true);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [confirmAction, setConfirmAction] = useState<PendingAction | null>(null);
  const [processingAction, setProcessingAction] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingNotifications(true);
    setLoadingApplications(true);
    try {
      const [
        activeColRes,
        allColRes,
        pendingAdminsRes,
        consultanciesRes,
        usersRes,
        paymentsRes,
        applicationsRes,
      ] = await Promise.all([
        collegesApi.list({ isActive: true, limit: 1 }),
        collegesApi.list({ limit: 1 }),
        usersApi.list({ role: "COLLEGE_ADMIN", isActive: false, limit: 10 }),
        CONSULTANCY_ENABLED
          ? usersApi.listConsultancies({ isActive: false, limit: 10 })
          : Promise.resolve(null),
        usersApi.list({ limit: 1 }),
        paymentsApi.list({ limit: 1 }),
        applicationsApi.list({ limit: 5 }),
      ]);
      setActiveColleges(activeColRes.pagination.total);
      setTotalColleges(allColRes.pagination.total);
      setPendingAdminCount(pendingAdminsRes.pagination.total);
      setPendingAdmins(pendingAdminsRes.data);
      setPendingConsultancyCount(consultanciesRes?.pagination.total ?? 0);
      setPendingConsultancies(consultanciesRes?.data ?? []);
      setTotalUsers(usersRes.pagination.total);
      setTotalPayments(paymentsRes.data.summary.capturedAmount);
      setRecentApplications(applicationsRes.data.items);
    } catch {
      // Keep defaults if offline
    } finally {
      setLoadingNotifications(false);
      setLoadingApplications(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleConfirmPendingAction() {
    if (!confirmAction) return;
    setProcessingAction(true);
    try {
      if (confirmAction.kind === "college-admin") {
        const { admin, mode } = confirmAction;
        const primaryCollege = admin.managedColleges?.[0];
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
        } else {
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
            title: "College registration rejected",
            message: `${admin.fullName} remains blocked from signing in.`,
          });
        }
      } else {
        const { consultancy, mode } = confirmAction;
        await usersApi.approveConsultancy(consultancy.id, {
          approved: mode === "approve",
          ...(mode === "reject" ? { reason: "Rejected by Super Admin" } : {}),
        });
        showToast({
          type: "success",
          title:
            mode === "approve"
              ? "Consultancy approved"
              : "Consultancy rejected",
          message: consultancy.name,
        });
      }
      setConfirmAction(null);
      window.dispatchEvent(new Event("superadmin:notifications-updated"));
      void loadOverview();
    } catch (err) {
      showToast({
        type: "error",
        title: "Action failed",
        message: err instanceof ApiClientError ? err.message : "Could not process approval",
      });
    } finally {
      setProcessingAction(false);
    }
  }

  const totalPendingNotifications = pendingAdminCount + pendingConsultancyCount;

  return (
    <SuperAdminShell>
      <PageHeader
        title="Super Admin Overview"
        description={
          CONSULTANCY_ENABLED
            ? "Monitor colleges, consultancies, seat inventory, and platform-wide admissions."
            : "Monitor colleges, seat inventory, and platform-wide admissions."
        }
        breadcrumbs={[{ label: "Super Admin" }, { label: "Overview" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/super-admin/college-admins"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              College Admins ({pendingAdminCount} pending)
            </Link>
            {CONSULTANCY_ENABLED && (
              <Link
                href="/super-admin/consultancies"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Consultancies ({pendingConsultancyCount} pending)
              </Link>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Colleges"
          value={activeColleges}
          subtitle={`${totalColleges} total registered`}
          icon={Building2}
          accent="blue"
        />
        <StatCard
          label="Platform Users"
          value={totalUsers}
          subtitle="Live count from auth directory"
          icon={Users}
          accent="emerald"
        />
        <StatCard
          label="Pending Approvals"
          value={totalPendingNotifications}
          subtitle={
            CONSULTANCY_ENABLED
              ? `${pendingAdminCount} college admins • ${pendingConsultancyCount} consultancies`
              : `${pendingAdminCount} pending college admins`
          }
          icon={Briefcase}
          accent="amber"
        />
        <StatCard
          label="Collected Booking Fees"
          value={`INR ${totalPayments.toLocaleString("en-IN")}`}
          subtitle="Across active admission cycles"
          icon={CreditCard}
          accent="violet"
        />
      </div>

      {/* Pending Notifications Panel */}
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Pending Approval Notifications
                </h2>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  {totalPendingNotifications}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {CONSULTANCY_ENABLED
                  ? "New college portal and consultancy registrations awaiting Super Admin review."
                  : "New college portal registrations awaiting Super Admin review."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href="/super-admin/college-admins"
              className="text-blue-600 hover:underline"
            >
              Manage College Admins &rarr;
            </Link>
            {CONSULTANCY_ENABLED && (
              <Link
                href="/super-admin/consultancies"
                className="text-blue-600 hover:underline"
              >
                Manage Consultancies &rarr;
              </Link>
            )}
          </div>
        </div>

        {loadingNotifications ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Loading pending notifications...
          </p>
        ) : totalPendingNotifications === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-6 text-sm text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>All caught up — no pending registration approvals.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {pendingAdmins.map((admin) => {
              const college = admin.managedColleges?.[0];
              return (
                <div
                  key={`pending-admin-${admin.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status="PENDING" label="College Registration" />
                      <p className="text-sm font-semibold text-slate-900">
                        {admin.fullName}
                      </p>
                      {college && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {college.name} ({college.code})
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {admin.email}
                      {admin.phone ? ` • ${admin.phone}` : ""} • Submitted{" "}
                      {new Date(admin.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          kind: "college-admin",
                          admin,
                          mode: "approve",
                        })
                      }
                      className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          kind: "college-admin",
                          admin,
                          mode: "reject",
                        })
                      }
                      className="rounded-md bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Reject
                    </button>
                    <Link
                      href="/super-admin/college-admins"
                      className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Review
                    </Link>
                  </div>
                </div>
              );
            })}

            {pendingConsultancies.map((c) => (
              <div
                key={`pending-consultancy-${c.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status="PENDING" label="Consultancy Registration" />
                    <p className="text-sm font-semibold text-slate-900">{c.name}</p>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {c.code}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.email} • {c.city}, {c.state} • Submitted{" "}
                    {new Date(c.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        kind: "consultancy",
                        consultancy: c,
                        mode: "approve",
                      })
                    }
                    className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        kind: "consultancy",
                        consultancy: c,
                        mode: "reject",
                      })
                    }
                    className="rounded-md bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    Reject
                  </button>
                  <Link
                    href="/super-admin/consultancies"
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Review
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-8 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Recent Applications Across Colleges
          </h2>
          <Link
            href="/super-admin/applications"
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            View all &rarr;
          </Link>
        </div>

        <DataTable
          loading={loadingApplications}
          data={recentApplications}
          rowKey={(row) => row.id}
          emptyTitle="No applications yet"
          emptyDescription="Recent student admission applications across colleges will appear here."
          columns={[
            {
              key: "number",
              header: "Application #",
              render: (row) => (
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {row.applicationNumber}
                </span>
              ),
            },
            { key: "student", header: "Student", render: (row) => row.studentName },
            { key: "college", header: "College", render: (row) => row.collegeName },
            { key: "course", header: "Course", render: (row) => row.courseName },
            {
              key: "status",
              header: "Status",
              render: (row) => <StatusBadge status={row.status} />,
            },
            {
              key: "submittedAt",
              header: "Submitted",
              render: (row) => new Date(row.submittedAt).toLocaleDateString(),
            },
          ]}
        />
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.mode === "approve"
            ? confirmAction.kind === "college-admin"
              ? "Approve College Registration"
              : "Approve Consultancy"
            : confirmAction?.kind === "college-admin"
              ? "Reject College Registration"
              : "Reject Consultancy"
        }
        description={
          confirmAction
            ? confirmAction.kind === "college-admin"
              ? confirmAction.mode === "approve"
                ? `Approve ${confirmAction.admin.fullName}${
                    confirmAction.admin.managedColleges?.[0]
                      ? ` and activate ${confirmAction.admin.managedColleges[0].name}`
                      : ""
                  }?`
                : `Reject ${confirmAction.admin.fullName}? They will remain blocked from signing in.`
              : confirmAction.mode === "approve"
                ? `Approve ${confirmAction.consultancy.name} so its admin can sign in?`
                : `Reject ${confirmAction.consultancy.name}? Its admin will remain blocked from signing in.`
            : ""
        }
        confirmLabel={confirmAction?.mode === "approve" ? "Approve" : "Reject"}
        variant={confirmAction?.mode === "approve" ? "primary" : "danger"}
        loading={processingAction}
        onConfirm={() => void handleConfirmPendingAction()}
        onCancel={() => setConfirmAction(null)}
      />
    </SuperAdminShell>
  );
}
