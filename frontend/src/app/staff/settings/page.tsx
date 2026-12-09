"use client";

import React from "react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import { ProfileSettingsPanel } from "@/components/auth/ProfileSettingsPanel";
import { PageHeader } from "@/components/ui";

export default function StaffSettingsPage() {
  return (
    <StaffShell>
      <PageHeader
        title="Profile & Password Settings"
        description="Update your staff profile details and change your password."
        breadcrumbs={[
          { label: "Staff Portal", href: "/staff" },
          { label: "Settings" },
        ]}
      />
      <ProfileSettingsPanel />
    </StaffShell>
  );
}

