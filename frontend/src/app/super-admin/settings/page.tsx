"use client";

import React from "react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import { ProfileSettingsPanel } from "@/components/auth/ProfileSettingsPanel";
import { PageHeader } from "@/components/ui";

export default function SuperAdminSettingsPage() {
  return (
    <SuperAdminShell>
      <PageHeader
        title="Settings"
        description="Manage your Super Admin profile and security credentials."
        breadcrumbs={[{ label: "Super Admin", href: "/super-admin" }, { label: "Settings" }]}
      />
      <ProfileSettingsPanel />
    </SuperAdminShell>
  );
}

