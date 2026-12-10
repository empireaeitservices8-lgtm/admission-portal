"use client";

import React from "react";
import {
  BookOpen,
  Building2,
  CalendarRange,
  LayoutDashboard,
  Lock,
} from "lucide-react";
import { DashboardShell, type SidebarNavItem } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

const COLLEGE_ADMIN_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/college-admin", icon: LayoutDashboard },
  { label: "Courses & Fees", href: "/college-admin/academics", icon: BookOpen },
  { label: "Admission Dates & Seats", href: "/college-admin/inventory", icon: CalendarRange },
  { label: "Blocked Seats", href: "/college-admin/bookings", icon: Lock },
  { label: "College Profile", href: "/college-admin/profile", icon: Building2 },
];

export function CollegeAdminShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const collegeName = user?.college?.name ?? "College Portal";

  return (
    <DashboardShell
      allowedRoles={["COLLEGE_ADMIN"]}
      portalTitle="SeatBlock"
      portalSubtitle="College Portal"
      navItems={COLLEGE_ADMIN_NAV}
      contextLabel={collegeName}
      loginPath="/college-admin/login"
    >
      {children}
    </DashboardShell>
  );
}
