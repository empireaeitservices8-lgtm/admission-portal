"use client";

import React from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { INITIAL_CYCLES, INITIAL_SEAT_INVENTORY } from "@/lib/mock-admin-data";

export default function CollegeAdminInventoryPage() {
  return (
    <CollegeAdminShell>
      <PageHeader
        title="Admission Cycles & Seat Inventory"
        description="Track active intake cycles and real-time seat quota availability."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Cycles & Inventory" },
        ]}
      />

      <div className="space-y-8">
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Admission Cycles</h2>
          <DataTable
            data={INITIAL_CYCLES}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: "Cycle", render: (r) => r.name },
              { key: "year", header: "Year", render: (r) => r.academicYear },
              {
                key: "dates",
                header: "Window",
                render: (r) => `${r.startDate} to ${r.endDate}`,
              },
              {
                key: "status",
                header: "Status",
                render: (r) => <StatusBadge status={r.status} />,
              },
            ]}
          />
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Seat Inventory</h2>
          <DataTable
            data={INITIAL_SEAT_INVENTORY}
            rowKey={(r) => r.id}
            columns={[
              { key: "course", header: "Course", render: (r) => r.courseName },
              {
                key: "quota",
                header: "Quota",
                render: (r) => <StatusBadge status={r.quotaType} variant="info" />,
              },
              { key: "total", header: "Total", render: (r) => r.totalSeats },
              { key: "available", header: "Available", render: (r) => r.availableSeats },
              { key: "held", header: "Held", render: (r) => r.heldSeats },
              { key: "booked", header: "Booked", render: (r) => r.bookedSeats },
            ]}
          />
        </div>
      </div>
    </CollegeAdminShell>
  );
}

