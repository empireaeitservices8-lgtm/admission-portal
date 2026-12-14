"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { ApiClientError, authApi } from "@/lib/api-client";
import { FeatureDisabledNotice, FormInput, useToast } from "@/components/ui";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function ConsultancyRegisterPage() {
  const { showToast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    consultancyName: "",
    consultancyCode: "",
    registrationNo: "",
    city: "",
    state: "",
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await authApi.registerConsultancy({
        ...form,
        registrationNo: form.registrationNo.trim(),
      });
      setSubmitted(true);
      showToast({
        type: "success",
        title: "Registration submitted",
        message: "Your consultancy is pending Super Admin approval.",
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to submit registration."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!CONSULTANCY_ENABLED) {
    return (
      <FeatureDisabledNotice
        title="Consultancy Registration Disabled"
        description="Consultancy onboarding is currently disabled on this platform."
      />
    );
  }

  if (submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">
            Registration Pending Approval
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your consultancy account has been created and is awaiting Super Admin review.
            You will be able to sign in once approved.
          </p>
          <Link
            href="/consultancy/login"
            className="mt-6 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Back to Consultancy Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Partner Onboarding
            </p>
            <h1 className="text-xl font-semibold text-slate-900">
              Consultancy Registration
            </h1>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <FormInput
            label="Representative Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            required
          />
          <FormInput
            label="Work Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <FormInput
            label="Phone Number"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            required
          />
          <FormInput
            label="Password"
            type="password"
            hint="Min 8 chars with upper, lower, and number"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <FormInput
            label="Consultancy Name"
            value={form.consultancyName}
            onChange={(e) => setForm({ ...form, consultancyName: e.target.value })}
            required
          />
          <FormInput
            label="Consultancy Code"
            placeholder="e.g. HORIZON01"
            value={form.consultancyCode}
            onChange={(e) => setForm({ ...form, consultancyCode: e.target.value })}
            required
          />
          <FormInput
            label="Registration No"
            placeholder="e.g. REG-2026-001"
            value={form.registrationNo}
            onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
            required
          />
          <FormInput
            label="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            required
          />
          <div className="sm:col-span-2">
            <FormInput
              label="State"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              required
            />
          </div>

          <div className="flex items-center justify-between pt-2 sm:col-span-2">
            <Link href="/consultancy/login" className="text-sm text-slate-600 hover:underline">
              Already approved? Sign in
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Submit for Approval"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

