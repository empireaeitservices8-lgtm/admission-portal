"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  RefreshCw,
  Users,
} from "lucide-react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import {
  DataTable,
  PageHeader,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  reportsApi,
  type ConsultancyReportData,
} from "@/lib/api-client";

export default function ConsultancyReportsPage() {
  const { showToast } = useToast();
  const [report, setReport] = useState<ConsultancyReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"activities" | "applications">("activities");

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getConsultancy();
      setReport(res.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load consultancy report",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  function exportCsv() {
    if (!report) return;
    if (tab === "activities") {
      const header = "Timestamp,Actor,Role,Activity,Entity,EntityId\n";
      const rows = report.activities
        .map(
          (a) =>
            `${a.createdAt},"${a.actorName}",${a.actorRole},${a.action},${a.entityType},${a.entityId}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "consultancy-activities-report.csv";
      link.click();
      URL.revokeObjectURL(url);
    } else {
      const header = "ApplicationNumber,Student,College,Course,Status,CreatedAt\n";
      const rows = report.recentApplications
        .map(
          (app) =>
            `${app.applicationNumber},"${app.studentName}","${app.collegeName}","${app.courseName}",${app.status},${app.createdAt}`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "consultancy-applications-report.csv";
      link.click();
      URL.revokeObjectURL(url);
    }
    showToast({ type: "success", title: "Report exported", message: "CSV downloaded." });
  }

  const summary = report?.summary;

  return (
    <ConsultancyShell>
      <PageHeader
        title="Consultancy Reports & Recent Activities"
        description={
          report?.consultancy
            ? `Live conversion metrics and recent activity trail for ${report.consultancy.name}.`
            : "Live conversion metrics and recent activity log for your consultancy."
        }
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Reports" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchReport()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={exportCsv}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Applications"
          value={summary?.submittedApplications ?? 0}
          subtitle="Total student applications"
          icon={FileText}
          accent="blue"
        />
        <StatCard
          label="Confirmed Bookings"
          value={summary?.confirmedBookings ?? 0}
          trend={`${summary?.conversionRate ?? 0}% conversion`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Active Seat Holds"
          value={summary?.activeHolds ?? 0}
          subtitle={`${summary?.totalBookings ?? 0} total seat bookings`}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Active Staff Counselors"
          value={summary?.activeStaffCounselors ?? 0}
          subtitle="Assigned to this consultancy"
          icon={Users}
          accent="violet"
        />
      </div>

      <div className="mb-4 flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("activities")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "activities"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Recent Activities ({report?.activities.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("applications")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "applications"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Recent Applications ({report?.recentApplications.length ?? 0})
        </button>
      </div>

      {tab === "activities" ? (
        <DataTable
          loading={loading}
          data={report?.activities ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No recorded consultancy activity yet"
          emptyDescription="Staff logins, counselor invites, and consultancy updates will appear here automatically."
          columns={[
            {
              key: "time",
              header: "Timestamp",
              render: (r) => (
                <span className="text-xs text-slate-600">
                  {new Date(r.createdAt).toLocaleString()}
                </span>
              ),
            },
            {
              key: "actor",
              header: "Actor",
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.actorName}</p>
                  <p className="text-xs text-slate-500">
                    {r.actorRole.replace(/_/g, " ")}
                  </p>
                </div>
              ),
            },
            {
              key: "action",
              header: "Activity",
              render: (r) => <StatusBadge status={r.action} variant="info" />,
            },
            {
              key: "entity",
              header: "Record",
              render: (r) => (
                <span className="text-xs text-slate-700">
                  {r.entityType} ({r.entityId})
                </span>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          loading={loading}
          data={report?.recentApplications ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No applications submitted yet"
          emptyDescription="Student admission applications submitted under your consultancy will appear here."
          columns={[
            {
              key: "number",
              header: "Application #",
              render: (r) => (
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {r.applicationNumber}
                </span>
              ),
            },
            { key: "student", header: "Student", render: (r) => r.studentName },
            { key: "college", header: "College", render: (r) => r.collegeName },
            { key: "course", header: "Course", render: (r) => r.courseName },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: "createdAt",
              header: "Submitted",
              render: (r) => new Date(r.createdAt).toLocaleDateString(),
            },
          ]}
        />
      )}
    </ConsultancyShell>
  );
}
