"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { getDashboardRouteForRole, useAuth } from "@/lib/auth-context";
import { CONSULTANCY_ENABLED } from "@/lib/features";
import { FormInput, useToast } from "@/components/ui";

export function PortalLoginForm({
  portal,
  title,
  subtitle,
  showConsultancyRegister = false,
  showCollegeRegister = false,
}: {
  portal: "unified" | "super-admin" | "college-admin" | "consultancy" | "staff";
  title: string;
  subtitle: string;
  showConsultancyRegister?: boolean;
  showCollegeRegister?: boolean;
}) {
  const { login } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const user = await login(portal, { email, password });
      showToast({
        type: "success",
        title: "Signed in",
        message: `Welcome back, ${user.fullName}`,
      });
      router.push(getDashboardRouteForRole(user.role));
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : "Unable to sign in. Please check your credentials.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              SeatBlock Admin
            </p>
            <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          </div>
        </div>

        <p className="mb-6 text-sm text-slate-500">{subtitle}</p>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormInput
            label="Work Email"
            type="email"
            placeholder="name@seatblock.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <FormInput
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <div className="flex items-center justify-between text-xs">
            <Link href="/forgot-password" className="font-medium text-blue-600 hover:text-blue-700">
              Forgot password?
            </Link>
            <Link href="/" className="text-slate-500 hover:text-slate-800">
              Switch portal
            </Link>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <span>{submitting ? "Signing in..." : "Sign in"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {showConsultancyRegister && CONSULTANCY_ENABLED && (
          <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            New consultancy partner?{" "}
            <Link
              href="/register/consultancy"
              className="font-medium text-blue-600 hover:text-blue-700"
            >
              Submit consultancy registration
            </Link>
          </div>
        )}

        {showCollegeRegister && (
          <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            New college institution?{" "}
            <Link
              href="/register/college"
              className="font-medium text-blue-600 hover:text-blue-700"
            >
              Register your college
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

