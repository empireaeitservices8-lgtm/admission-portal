"use client";

import React from "react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { INITIAL_BOOKINGS } from "@/lib/mock-admin-data";

export default function StaffBookingsPage() {
  return (
    <StaffShell>
      <PageHeader
        title="Booking Status"
        description="Monitor seat hold and booking payment status for your assigned students."
        breadcrumbs={[{ label: "Staff Portal", href: "/staff" }, { label: "Bookings" }]}
      />

      <DataTable
        data={INITIAL_BOOKINGS}
        rowKey={(r) => r.id}
        columns={[
          { key: "code", header: "Booking Code", render: (r) => r.bookingCode },
          { key: "student", header: "Student", render: (r) => r.studentName },
          { key: "college", header: "College", render: (r) => r.collegeName },
          { key: "course", header: "Course", render: (r) => r.courseName },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
        ]}
      />
    </StaffShell>
  );
}

