"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase, Building2, CreditCard, Users } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { collegesApi, usersApi } from "@/lib/api-client";
import { INITIAL_APPLICATIONS, INITIAL_PAYMENTS } from "@/lib/mock-admin-data";

export default function SuperAdminOverviewPage() {
  const [activeColleges, setActiveColleges] = useState(0);
  const [totalColleges, setTotalColleges] = useState(0);
  const [pendingConsultancies, setPendingConsultancies] = useState(0);
  const [totalUsers, setTotalUsers] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const [activeColRes, allColRes, consultanciesRes, usersRes] = await Promise.all([
          collegesApi.list({ isActive: true, limit: 1 }),
          collegesApi.list({ limit: 1 }),
          usersApi.listConsultancies({ isActive: false, limit: 1 }),
          usersApi.list({ limit: 1 }),
        ]);
        setActiveColleges(activeColRes.pagination.total);
        setTotalColleges(allColRes.pagination.total);
        setPendingConsultancies(consultanciesRes.pagination.total);
        setTotalUsers(usersRes.pagination.total);
      } catch {
        // Keep defaults if offline
      }
    })();
  }, []);

  const totalPayments = INITIAL_PAYMENTS.reduce((sum, p) => sum + p.amount, 0);

  return (
    <SuperAdminShell>
      <PageHeader
        title="Super Admin Overview"
        description="Monitor colleges, consultancies, seat inventory, and platform-wide admissions."
        breadcrumbs={[{ label: "Super Admin" }, { label: "Overview" }]}
        actions={
          /*
          <Link
            href="/super-admin/consultancies"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Review Pending Consultancies ({pendingConsultancies})
          </Link>
          */
          undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
        {/*
        <StatCard
          label="Pending Consultancies"
          value={pendingConsultancies}
          subtitle="Awaiting Super Admin approval"
          icon={Briefcase}
          accent="amber"
        />
        */}
        <StatCard
          label="Collected Booking Fees"
          value={`INR ${totalPayments.toLocaleString("en-IN")}`}
          subtitle="Across active admission cycles"
          icon={CreditCard}
          accent="violet"
        />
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
          data={INITIAL_APPLICATIONS}
          rowKey={(row) => row.id}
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
            { key: "submittedAt", header: "Submitted", render: (row) => row.submittedAt },
          ]}
        />
      </div>
    </SuperAdminShell>
  );
}
