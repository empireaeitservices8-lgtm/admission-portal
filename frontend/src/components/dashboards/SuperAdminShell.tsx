"use client";

import React from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CreditCard,
  LayoutDashboard,
  Settings,
  UserCog,
} from "lucide-react";
import { DashboardShell, type SidebarNavItem } from "@/components/ui";

const SUPER_ADMIN_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/super-admin", icon: LayoutDashboard },
  { label: "Colleges", href: "/super-admin/colleges", icon: Building2 },
  { label: "College Admins", href: "/super-admin/college-admins", icon: UserCog },
  { label: "Academics & Seats", href: "/super-admin/academics", icon: BookOpen },
  { label: "Admissions & Payments", href: "/super-admin/admissions", icon: CreditCard },
  { label: "Consultancies", href: "/super-admin/consultancies", icon: Briefcase },
  { label: "Reports", href: "/super-admin/reports", icon: BarChart3 },
  { label: "Audit Logs", href: "/super-admin/audit-logs", icon: Activity },
  { label: "Settings", href: "/super-admin/settings", icon: Settings },
];

export function SuperAdminShell({ children }: { children: React.ReactNode }) {
  return (
    <DashboardShell
      allowedRoles={["SUPER_ADMIN"]}
      portalTitle="SeatBlock"
      portalSubtitle="Super Admin"
      navItems={SUPER_ADMIN_NAV}
      contextLabel="Platform Governance"
      loginPath="/super-admin/login"
    >
      {children}
    </DashboardShell>
  );
}

