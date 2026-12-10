"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  LayoutDashboard,
  Settings,
  UserCog,
} from "lucide-react";
import {
  DashboardShell,
  type SidebarNavItem,
  type TopbarNotificationItem,
} from "@/components/ui";
import { usersApi } from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const BASE_SUPER_ADMIN_NAV: SidebarNavItem[] = [
  { label: "Overview", href: "/super-admin", icon: LayoutDashboard },
  { label: "Colleges", href: "/super-admin/colleges", icon: Building2 },
  { label: "College Admins", href: "/super-admin/college-admins", icon: UserCog },
  { label: "Academics & Courses", href: "/super-admin/academics", icon: BookOpen },
  { label: "Applications", href: "/super-admin/applications", icon: FileText },
  { label: "Seat Bookings", href: "/super-admin/admissions", icon: CheckCircle2 },
  { label: "Payments", href: "/super-admin/payments", icon: CreditCard },
  { label: "Consultancies", href: "/super-admin/consultancies", icon: Briefcase },
  { label: "Reports", href: "/super-admin/reports", icon: BarChart3 },
  { label: "Audit Logs", href: "/super-admin/audit-logs", icon: Activity },
  { label: "Settings", href: "/super-admin/settings", icon: Settings },
];

export function SuperAdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [pendingAdminCount, setPendingAdminCount] = useState(0);
  const [pendingConsultancyCount, setPendingConsultancyCount] = useState(0);
  const [notifications, setNotifications] = useState<TopbarNotificationItem[]>([]);

  useEffect(() => {
    let active = true;

    async function loadNotifications() {
      try {
        const [adminsRes, consultanciesRes] = await Promise.all([
          usersApi.list({ role: "COLLEGE_ADMIN", isActive: false, limit: 5 }),
          CONSULTANCY_ENABLED
            ? usersApi.listConsultancies({ isActive: false, limit: 5 })
            : Promise.resolve(null),
        ]);
        if (!active) return;

        setPendingAdminCount(adminsRes.pagination.total);
        setPendingConsultancyCount(consultanciesRes?.pagination.total ?? 0);

        const adminItems: TopbarNotificationItem[] = adminsRes.data.map((admin) => ({
          id: `admin-${admin.id}`,
          title: admin.fullName,
          subtitle: admin.managedColleges?.[0]
            ? `${admin.managedColleges[0].name} • ${admin.email}`
            : admin.email,
          href: "/super-admin/college-admins",
          badge: "College Admin",
        }));

        const consultancyItems: TopbarNotificationItem[] = consultanciesRes
          ? consultanciesRes.data.map((c) => ({
              id: `consultancy-${c.id}`,
              title: c.name,
              subtitle: `${c.email} • ${c.city}, ${c.state}`,
              href: "/super-admin/consultancies",
              badge: "Consultancy",
            }))
          : [];

        setNotifications([...adminItems, ...consultancyItems]);
      } catch {
        // Keep shell functional if offline
      }
    }

    void loadNotifications();
    const handleRefresh = () => {
      void loadNotifications();
    };
    window.addEventListener("superadmin:notifications-updated", handleRefresh);

    return () => {
      active = false;
      window.removeEventListener("superadmin:notifications-updated", handleRefresh);
    };
  }, [pathname]);

  const navItems = useMemo<SidebarNavItem[]>(
    () =>
      BASE_SUPER_ADMIN_NAV.filter(
        (item) => CONSULTANCY_ENABLED || item.href !== "/super-admin/consultancies"
      ).map((item) => {
        if (item.href === "/super-admin/college-admins" && pendingAdminCount > 0) {
          return { ...item, badge: pendingAdminCount };
        }
        if (item.href === "/super-admin/consultancies" && pendingConsultancyCount > 0) {
          return { ...item, badge: pendingConsultancyCount };
        }
        return item;
      }),
    [pendingAdminCount, pendingConsultancyCount]
  );

  return (
    <DashboardShell
      allowedRoles={["SUPER_ADMIN"]}
      portalTitle="SeatBlock"
      portalSubtitle="Super Admin"
      navItems={navItems}
      contextLabel="Platform Governance"
      loginPath="/super-admin/login"
      notifications={notifications}
      notificationCount={pendingAdminCount + pendingConsultancyCount}
    >
      {children}
    </DashboardShell>
  );
}
