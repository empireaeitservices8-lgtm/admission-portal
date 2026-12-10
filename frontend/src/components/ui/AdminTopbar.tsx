"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, LogOut, Menu, UserCircle2 } from "lucide-react";
import type { AuthUser } from "@/types/auth";
import { StatusBadge } from "./StatusBadge";

export interface TopbarNotificationItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
}

export function AdminTopbar({
  user,
  onMenuClick,
  onLogout,
  contextLabel,
  notifications = [],
  notificationCount,
}: {
  user: AuthUser;
  onMenuClick: () => void;
  onLogout: () => void;
  contextLabel?: string;
  notifications?: TopbarNotificationItem[];
  notificationCount?: number;
}) {
  const [notifOpen, setNotifOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const resolvedCount = notificationCount ?? notifications.length;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [notifOpen]);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        {contextLabel && (
          <div className="hidden items-center gap-2 sm:flex">
            <span className="text-sm font-medium text-slate-700">{contextLabel}</span>
            <StatusBadge status={user.role} />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          >
            <Bell className="h-4 w-4" />
            {resolvedCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                {resolvedCount > 99 ? "99+" : resolvedCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Pending Notifications
                </p>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                  {resolvedCount}
                </span>
              </div>
              {notifications.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">
                  No pending notifications right now.
                </p>
              ) : (
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setNotifOpen(false)}
                      className="block px-4 py-3 transition-colors hover:bg-slate-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {item.title}
                        </p>
                        {item.badge && (
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {item.subtitle}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-3 sm:flex">
          <UserCircle2 className="h-8 w-8 text-slate-400" />
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">{user.fullName}</p>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </header>
  );
}

