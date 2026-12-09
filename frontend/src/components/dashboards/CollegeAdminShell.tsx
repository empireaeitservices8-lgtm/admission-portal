"use client";

import React from "react";
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarRange,
  CheckSquare,
  FileText,
  LayoutDashboard,
} from "lucide-react";
import { DashboardShell, type SidebarNavItem } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

const COLLEGE_ADMIN_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/college-admin", icon: LayoutDashboard },
  { label: "College Profile", href: "/college-admin/profile", icon: Building2 },
  { label: "Departments & Courses", href: "/college-admin/academics", icon: BookOpen },
  { label: "Cycles & Seat Inventory", href: "/college-admin/inventory", icon: CalendarRange },
  { label: "Student Applications", href: "/college-admin/applications", icon: FileText },
  { label: "Bookings & Admissions", href: "/college-admin/bookings", icon: CheckSquare },
  { label: "Payments & Reports", href: "/college-admin/reports", icon: BarChart3 },
];

export function CollegeAdminShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const collegeName = user?.college?.name ?? "Assigned College";

  return (
    <DashboardShell
      allowedRoles={["COLLEGE_ADMIN"]}
      portalTitle="SeatBlock"
      portalSubtitle="College Admin"
      navItems={COLLEGE_ADMIN_NAV}
      contextLabel={collegeName}
      loginPath="/college-admin/login"
    >
      {children}
    </DashboardShell>
  );
}

