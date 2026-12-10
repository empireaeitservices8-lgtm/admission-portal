"use client";

import React, { useEffect, useState } from "react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import { ProfileSettingsPanel } from "@/components/auth/ProfileSettingsPanel";
import { FormInput, PageHeader, useToast } from "@/components/ui";
import { ApiClientError, collegesApi } from "@/lib/api-client";

export default function CollegeAdminProfilePage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accreditation, setAccreditation] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [country, setCountry] = useState("India");
  const [website, setWebsite] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await collegesApi.getMine();
        if (!active) return;
        const c = res.data;
        setCode(c.code);
        setName(c.name);
        setAccreditation(c.accreditation ?? "");
        setCity(c.city);
        setState(c.state);
        setCountry(c.country || "India");
        setWebsite(c.website ?? "");
      } catch (err) {
        if (active) {
          showToast({
            type: "error",
            title: "Failed to load college profile",
            message: err instanceof ApiClientError ? err.message : undefined,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [showToast]);

  async function handleSaveCollege(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await collegesApi.updateMine({
        name: name.trim(),
        accreditation: accreditation.trim() || null,
        city: city.trim(),
        state: state.trim(),
        country: country.trim() || "India",
        website: website.trim() || null,
      });
      showToast({
        type: "success",
        title: "College profile updated",
        message: `${name} details saved.`,
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : "Could not save profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="College Profile & Account"
        description="Manage your institution details and your login credentials."
        breadcrumbs={[
          { label: "College Portal", href: "/college-admin" },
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
              Code: {loading ? "Loading..." : code || "—"}
            </p>
          </div>
          <FormInput
            label="Institution Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <FormInput
            label="Accreditation / University"
            value={accreditation}
            onChange={(e) => setAccreditation(e.target.value)}
            placeholder="e.g. NAAC A+ or University of Calicut"
          />
          <FormInput
            label="City / District"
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
          <FormInput
            label="Country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            required
          />
          <FormInput
            label="Website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://example.edu.in"
          />
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving || loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Institution Profile"}
            </button>
          </div>
        </form>

        <ProfileSettingsPanel />
      </div>
    </CollegeAdminShell>
  );
}
