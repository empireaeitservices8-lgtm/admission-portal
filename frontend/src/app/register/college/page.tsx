"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2 } from "lucide-react";
import { ApiClientError, authApi } from "@/lib/api-client";
import { FormInput, useToast } from "@/components/ui";

export default function CollegeRegisterPage() {
  const { showToast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    collegeName: "",
    collegeCode: "",
    city: "",
    state: "",
    country: "India",
    accreditation: "",
    website: "",
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await authApi.registerCollege({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        collegeName: form.collegeName.trim(),
        collegeCode: form.collegeCode.trim() || undefined,
        city: form.city.trim(),
        state: form.state.trim(),
        country: form.country.trim() || "India",
        accreditation: form.accreditation.trim() || undefined,
        website: form.website.trim() || undefined,
      });
      setSubmitted(true);
      showToast({
        type: "success",
        title: "College registration submitted",
        message: "Your college is pending Super Admin approval.",
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailMsg = err.details
          ?.map((d) => `${d.path.replace(/^body\./, "")}: ${d.message}`)
          .join(" • ");
        setError(detailMsg || err.message);
      } else {
        setError("Failed to submit registration.");
      }
    } finally {
      setSubmitting(false);
    }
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
            Your college account has been submitted and is awaiting Super Admin approval.
            Once approved, you can sign in to set admission dates, add courses and tuition
            fees, manage available seats, and view blocked seats.
          </p>
          <Link
            href="/college-admin/login"
            className="mt-6 inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Back to College Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Institution Onboarding
            </p>
            <h1 className="text-xl font-semibold text-slate-900">
              College Registration
            </h1>
          </div>
        </div>

        <p className="mb-6 text-sm text-slate-500">
          Register your college to manage courses, tuition fees, available seats, and
          admission dates. Accounts require Super Admin approval before sign-in.
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Representative &amp; Login Account
            </h2>
          </div>

          <FormInput
            label="Representative Full Name"
            placeholder="e.g. Dr. Meera Iyer"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            required
          />
          <FormInput
            label="Official Work Email"
            type="email"
            placeholder="admissions@college.edu.in"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <FormInput
            label="Phone Number"
            placeholder="e.g. 9876543210"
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

          <div className="mt-2 border-t border-slate-100 pt-4 sm:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              College Details
            </h2>
          </div>

          <div className="sm:col-span-2">
            <FormInput
              label="College Name"
              placeholder="e.g. Government Engineering College"
              value={form.collegeName}
              onChange={(e) => setForm({ ...form, collegeName: e.target.value })}
              required
            />
          </div>
          <FormInput
            label="College Code (Optional)"
            placeholder="Auto-generated if left blank"
            value={form.collegeCode}
            onChange={(e) => setForm({ ...form, collegeCode: e.target.value })}
          />
          <FormInput
            label="Accreditation / University"
            placeholder="e.g. NAAC A+ or University of Calicut"
            value={form.accreditation}
            onChange={(e) => setForm({ ...form, accreditation: e.target.value })}
          />
          <FormInput
            label="City / District"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            required
          />
          <FormInput
            label="State"
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
            required
          />
          <FormInput
            label="Country"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
            required
          />
          <FormInput
            label="Website (Optional)"
            placeholder="https://example.edu.in"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />

          <div className="mt-2 sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? "Submitting registration..." : "Submit College Registration"}
            </button>
          </div>
        </form>

        <div className="mt-5 text-center text-xs text-slate-500">
          Already registered and approved?{" "}
          <Link href="/college-admin/login" className="font-medium text-blue-600 hover:underline">
            Sign in to College Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
