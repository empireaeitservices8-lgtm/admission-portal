"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { UserRole } from "@/types/auth";
import { getDashboardRouteForRole, useAuth } from "@/lib/auth-context";
import { AdminSidebar, type SidebarNavItem } from "./AdminSidebar";
import { AdminTopbar } from "./AdminTopbar";
import { LoadingState } from "./LoadingState";

export function DashboardShell({
  allowedRoles,
  portalTitle,
  portalSubtitle,
  navItems,
  contextLabel,
  loginPath = "/login",
  children,
}: {
  allowedRoles: UserRole[];
  portalTitle: string;
  portalSubtitle: string;
  navItems: SidebarNavItem[];
  contextLabel?: string;
  loginPath?: string;
  children: React.ReactNode;
}) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace(loginPath);
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      router.replace(getDashboardRouteForRole(user.role));
    }
  }, [user, isLoading, allowedRoles, loginPath, router]);

  if (isLoading || !user || !allowedRoles.includes(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm">
          <LoadingState message="Verifying your session..." />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <AdminSidebar
        portalTitle={portalTitle}
        portalSubtitle={portalSubtitle}
        items={navItems}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar
          user={user}
          onMenuClick={() => setSidebarOpen(true)}
          onLogout={() => void logout()}
          contextLabel={contextLabel}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

