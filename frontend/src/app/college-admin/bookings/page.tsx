"use client";

import React, { useState } from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  ConfirmDialog,
  DataTable,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_BOOKINGS, type BookingRecord } from "@/lib/mock-admin-data";

export default function CollegeAdminBookingsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const collegeId = user?.college?.id ?? "col_1";

  const [bookings, setBookings] = useState<BookingRecord[]>(
    INITIAL_BOOKINGS.filter((b) => b.collegeId === collegeId)
  );
  const [tab, setTab] = useState<"requests" | "confirmed">("requests");
  const [actionTarget, setActionTarget] = useState<{
    booking: BookingRecord;
    nextStatus: "CONFIRMED" | "CANCELLED";
  } | null>(null);

  function handleConfirm() {
    if (!actionTarget) return;
    setBookings((prev) =>
      prev.map((b) =>
        b.id === actionTarget.booking.id
          ? { ...b, status: actionTarget.nextStatus }
          : b
      )
    );
    showToast({
      type: "success",
      title: `Booking ${actionTarget.nextStatus.toLowerCase()}`,
      message: actionTarget.booking.bookingCode,
    });
    setActionTarget(null);
  }

  const visible =
    tab === "requests"
      ? bookings.filter((b) => b.status === "PENDING_PAYMENT")
      : bookings.filter((b) => b.status === "CONFIRMED");

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Booking Requests & Confirmed Admissions"
        description="Approve or reject pending seat booking requests and review confirmed admissions."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Bookings" },
        ]}
      />

      <div className="mb-5 flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("requests")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "requests"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Booking Requests
        </button>
        <button
          type="button"
          onClick={() => setTab("confirmed")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
            tab === "confirmed"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Confirmed Admissions
        </button>
      </div>

      <DataTable
        data={visible}
        rowKey={(r) => r.id}
        columns={[
          { key: "code", header: "Booking Code", render: (r) => r.bookingCode },
          { key: "student", header: "Student", render: (r) => r.studentName },
          { key: "course", header: "Course", render: (r) => r.courseName },
          { key: "quota", header: "Quota", render: (r) => r.quotaType },
          {
            key: "amount",
            header: "Fee",
            render: (r) => `INR ${r.amount.toLocaleString("en-IN")}`,
          },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
          ...(tab === "requests"
            ? [
                {
                  key: "actions",
                  header: "Actions",
                  render: (r: BookingRecord) => (
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setActionTarget({ booking: r, nextStatus: "CONFIRMED" })
                        }
                        className="text-xs font-medium text-emerald-600 hover:underline"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActionTarget({ booking: r, nextStatus: "CANCELLED" })
                        }
                        className="text-xs font-medium text-rose-600 hover:underline"
                      >
                        Reject
                      </button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={
          actionTarget?.nextStatus === "CONFIRMED"
            ? "Approve Seat Booking"
            : "Reject Seat Booking"
        }
        description={`Confirm action on booking ${actionTarget?.booking.bookingCode ?? ""}?`}
        confirmLabel={actionTarget?.nextStatus === "CONFIRMED" ? "Approve" : "Reject"}
        variant={actionTarget?.nextStatus === "CONFIRMED" ? "primary" : "danger"}
        onConfirm={handleConfirm}
        onCancel={() => setActionTarget(null)}
      />
    </CollegeAdminShell>
  );
}

