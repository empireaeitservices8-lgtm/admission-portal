"use client";

import React from "react";
import { ConsultancyShell } from "@/components/dashboards/ConsultancyShell";
import { ProfileSettingsPanel } from "@/components/auth/ProfileSettingsPanel";
import { PageHeader, StatusBadge } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";

export default function ConsultancyProfilePage() {
  const { user } = useAuth();

  return (
    <ConsultancyShell>
      <PageHeader
        title="Consultancy Profile"
        description="View your consultancy organization details and manage your account."
        breadcrumbs={[
          { label: "Consultancy", href: "/consultancy" },
          { label: "Profile" },
        ]}
      />

      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {user?.consultancy?.name ?? "Consultancy Organization"}
            </h2>
            <p className="text-xs text-slate-500">
              Code: {user?.consultancy?.code ?? "N/A"}
            </p>
          </div>
          <StatusBadge
            status={user?.consultancy?.isActive ? "APPROVED" : "PENDING"}
            label={user?.consultancy?.isActive ? "Approved" : "Pending"}
          />
        </div>
      </div>

      <ProfileSettingsPanel />
    </ConsultancyShell>
  );
}

