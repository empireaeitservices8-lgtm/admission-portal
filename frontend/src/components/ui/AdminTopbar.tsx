"use client";

import React from "react";
import { Bell, LogOut, Menu, UserCircle2 } from "lucide-react";
import type { AuthUser } from "@/types/auth";
import { StatusBadge } from "./StatusBadge";

export function AdminTopbar({
  user,
  onMenuClick,
  onLogout,
  contextLabel,
}: {
  user: AuthUser;
  onMenuClick: () => void;
  onLogout: () => void;
  contextLabel?: string;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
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
        <button
          type="button"
          aria-label="Notifications"
          className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-blue-600" />
        </button>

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

