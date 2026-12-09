"use client";

import React from "react";
import { Download } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import { DataTable, PageHeader, StatCard, useToast } from "@/components/ui";
import { INITIAL_COLLEGES } from "@/lib/mock-admin-data";

export default function SuperAdminReportsPage() {
  const { showToast } = useToast();

  function exportCsv() {
    const header = "College,Code,City,TotalSeats,BookedSeats\n";
    const rows = INITIAL_COLLEGES.map(
      (c) => `"${c.name}",${c.code},${c.city},${c.totalSeats},${c.bookedSeats}`
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "seatblock-platform-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast({ type: "success", title: "Report exported", message: "CSV downloaded." });
  }

  return (
    <SuperAdminShell>
      <PageHeader
        title="Platform Reports"
        description="Seat utilization, enrollment conversion, and college performance metrics."
        breadcrumbs={[{ label: "Super Admin", href: "/super-admin" }, { label: "Reports" }]}
        actions={
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Total Seat Capacity" value={1260} accent="blue" />
        <StatCard label="Total Booked Seats" value={707} trend="56.1% utilization" accent="emerald" />
        <StatCard label="Active Consultancies" value={12} accent="violet" />
      </div>

      <DataTable
        data={INITIAL_COLLEGES}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", header: "College", render: (r) => r.name },
          { key: "city", header: "City", render: (r) => r.city },
          { key: "total", header: "Total Seats", render: (r) => r.totalSeats },
          { key: "booked", header: "Booked Seats", render: (r) => r.bookedSeats },
          {
            key: "rate",
            header: "Fill Rate",
            render: (r) =>
              r.totalSeats > 0
                ? `${Math.round((r.bookedSeats / r.totalSeats) * 100)}%`
                : "0%",
          },
        ]}
      />
    </SuperAdminShell>
  );
}

