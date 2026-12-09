"use client";

import React, { useState } from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { ProfileSettingsPanel } from "@/components/auth/ProfileSettingsPanel";
import { FormInput, PageHeader, useToast } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { INITIAL_COLLEGES } from "@/lib/mock-admin-data";

export default function CollegeAdminProfilePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const college =
    INITIAL_COLLEGES.find((c) => c.id === user?.college?.id) ?? INITIAL_COLLEGES[0]!;

  const [name, setName] = useState(user?.college?.name ?? college.name);
  const [city, setCity] = useState(college.city);
  const [state, setState] = useState(college.state);
  const [website, setWebsite] = useState(college.website);

  function handleSaveCollege(e: React.FormEvent) {
    e.preventDefault();
    showToast({
      type: "success",
      title: "College profile updated",
      message: `${name} details saved.`,
    });
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="College Profile & Account"
        description="Manage your assigned college details and your personal login credentials."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Profile" },
        ]}
      />

      <div className="space-y-6">
        <form
          onSubmit={handleSaveCollege}
          className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <h2 className="text-base font-semibold text-slate-900">Institution Details</h2>
            <p className="text-xs text-slate-500">
              Code: {user?.college?.code ?? college.code}
            </p>
          </div>
          <FormInput
            label="Institution Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <FormInput
            label="Website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <FormInput
            label="City"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            required
          />
          <FormInput
            label="State"
            value={state}
            onChange={(e) => setState(e.target.value)}
            required
          />
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Save Institution Profile
            </button>
          </div>
        </form>

        <ProfileSettingsPanel />
      </div>
    </CollegeAdminShell>
  );
}

