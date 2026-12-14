"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { EmptyState, LoadingState, PageHeader, StatusBadge, useToast } from "@/components/ui";
import {
  ApiClientError,
  notificationsApi,
  type NotificationItem,
} from "@/lib/api-client";

export default function StaffNotificationsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await notificationsApi.list();
      setItems(res.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load notifications",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  async function markAllRead() {
    try {
      await notificationsApi.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    }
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
            disabled={items.length === 0}
            onClick={() => void markAllRead()}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Mark all as read
          </button>
        }
      />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Updates on assigned student applications and bookings will appear here."
        />
      ) : (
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
                  <p className="mt-1 text-xs text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <StatusBadge
                status={n.read ? "READ" : "UNREAD"}
                variant={n.read ? "neutral" : "info"}
              />
            </div>
          ))}
        </div>
      )}
    </StaffShell>
  );
}
