"use client";

import React from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { DataTable, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_PAYMENTS } from "@/lib/mock-admin-data";

export default function CollegeAdminReportsPage() {
  const { user } = useAuth();
  const collegeName = user?.college?.name;
  const payments = collegeName
    ? INITIAL_PAYMENTS.filter((p) => p.collegeName === collegeName)
    : INITIAL_PAYMENTS;

  const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0);

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Payment Summary & Reports"
        description="Fee collection summary and admission conversion reports for your college."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Payments & Reports" },
        ]}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Booking Revenue"
          value={`INR ${totalCollected.toLocaleString("en-IN")}`}
          accent="emerald"
        />
        <StatCard label="Transactions" value={payments.length} accent="blue" />
        <StatCard label="Seat Conversion Rate" value="68.5%" accent="violet" />
      </div>

      <DataTable
        data={payments}
        rowKey={(r) => r.id}
        columns={[
          { key: "booking", header: "Booking Code", render: (r) => r.bookingCode },
          { key: "student", header: "Student", render: (r) => r.studentName },
          {
            key: "amount",
            header: "Amount",
            render: (r) => `INR ${r.amount.toLocaleString("en-IN")}`,
          },
          { key: "order", header: "Order ID", render: (r) => r.razorpayOrderId },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
          { key: "paidAt", header: "Timestamp", render: (r) => r.paidAt },
        ]}
      />
    </CollegeAdminShell>
  );
}

