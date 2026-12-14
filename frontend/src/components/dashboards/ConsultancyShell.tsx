"use client";

import React from "react";
import {
  BarChart3,
  Briefcase,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Users,
} from "lucide-react";
import { DashboardShell, FeatureDisabledNotice, type SidebarNavItem } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const CONSULTANCY_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/consultancy", icon: LayoutDashboard },
  { label: "Consultancy Profile", href: "/consultancy/profile", icon: Briefcase },
  { label: "Staff Management", href: "/consultancy/staff", icon: Users },
  { label: "Student Assignments", href: "/consultancy/students", icon: GraduationCap },
  { label: "Applications", href: "/consultancy/applications", icon: FileText },
  { label: "Reports & Activity", href: "/consultancy/reports", icon: BarChart3 },
];

export function ConsultancyShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const consultancyName = user?.consultancy?.name ?? "Consultancy Workspace";

  if (!CONSULTANCY_ENABLED) {
    return (
      <FeatureDisabledNotice
        title="Consultancy Portal Disabled"
        description="Consultancy features are currently disabled on this platform."
      />
    );
  }

  return (
    <DashboardShell
      allowedRoles={["CONSULTANCY_ADMIN"]}
      portalTitle="SeatBlock"
      portalSubtitle="Consultancy Admin"
      navItems={CONSULTANCY_NAV}
      contextLabel={consultancyName}
      loginPath="/consultancy/login"
    >
      {children}
    </DashboardShell>
  );
}

