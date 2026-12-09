"use client";

import React from "react";
import {
  Bell,
  CalendarCheck,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { DashboardShell, type SidebarNavItem } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

const STAFF_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/staff", icon: LayoutDashboard },
  { label: "Assigned Students", href: "/staff/students", icon: GraduationCap },
  { label: "Applications & Notes", href: "/staff/applications", icon: FileText },
  { label: "Booking Status", href: "/staff/bookings", icon: CalendarCheck },
  { label: "Notifications", href: "/staff/notifications", icon: Bell },
  { label: "Profile & Security", href: "/staff/settings", icon: Settings },
];

export function StaffShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const label = user?.consultancy?.name
    ? `${user.consultancy.name} (Staff)`
    : "Consultancy Staff";

  return (
    <DashboardShell
      allowedRoles={["CONSULTANCY_STAFF"]}
      portalTitle="SeatBlock"
      portalSubtitle="Staff Portal"
      navItems={STAFF_NAV}
      contextLabel={label}
      loginPath="/staff/login"
    >
      {children}
    </DashboardShell>
  );
}

