"use client";

import React, { useState } from "react";
import { Bell } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { PageHeader, StatusBadge } from "@/components/ui";

const INITIAL_NOTIFICATIONS = [
  {
    id: "n1",
    title: "Application Under Review",
    message: "Aarav Sharma's B.Tech CSE application moved to UNDER_REVIEW.",
    time: "2 hours ago",
    read: false,
  },
  {
    id: "n2",
    title: "Booking Fee Payment Pending",
    message: "Reminder: Booking BK-90124 is awaiting payment completion.",
    time: "Yesterday",
    read: true,
  },
];

export default function StaffNotificationsPage() {
  const [items, setItems] = useState(INITIAL_NOTIFICATIONS);

  function markAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  return (
    <StaffShell>
      <PageHeader
        title="Notifications"
        description="Updates on assigned student applications and seat bookings."
        breadcrumbs={[
          { label: "Staff Portal", href: "/staff" },
          { label: "Notifications" },
        ]}
        actions={
          <button
            type="button"
            onClick={markAllRead}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Mark all as read
          </button>
        }
      />

      <div className="space-y-3">
        {items.map((n) => (
          <div
            key={n.id}
            className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Bell className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                <p className="mt-1 text-xs text-slate-400">{n.time}</p>
              </div>
            </div>
            <StatusBadge
              status={n.read ? "READ" : "UNREAD"}
              variant={n.read ? "neutral" : "info"}
            />
          </div>
        ))}
      </div>
    </StaffShell>
  );
}

