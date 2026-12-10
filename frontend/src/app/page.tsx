"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Briefcase, ShieldCheck, UserCheck } from "lucide-react";
import { getDashboardRouteForRole, useAuth } from "@/lib/auth-context";
import { CONSULTANCY_ENABLED } from "@/lib/features";

const PORTALS = [
  {
    title: "Super Admin Portal",
    description: "Platform governance, colleges, reports, and audit logs.",
    href: "/super-admin/login",
    icon: ShieldCheck,
    consultancyOnly: false,
  },
  {
    title: "College Portal",
    description: "Register your college, set admission dates, manage courses, fees, available seats, and view blocked seats.",
    href: "/college-admin/login",
    icon: Building2,
    consultancyOnly: false,
  },
  {
    title: "Consultancy Admin Portal",
    description: "Manage consultancy staff, student assignments, and application progress.",
    href: "/consultancy/login",
    icon: Briefcase,
    consultancyOnly: true,
  },
  {
    title: "Consultancy Staff Portal",
    description: "Assist assigned students, log follow-ups, and track seat bookings.",
    href: "/staff/login",
    icon: UserCheck,
    consultancyOnly: true,
  },
];

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && user && user.role !== "STUDENT") {
      router.replace(getDashboardRouteForRole(user.role));
    }
  }, [user, isLoading, router]);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-14 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-600/15">
            SeatBlock Administrative Suite
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            College Admission &amp; Seat Booking Portals
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
            {CONSULTANCY_ENABLED
              ? "Select your administrative portal to sign in, or submit a new college or consultancy registration for Super Admin approval."
              : "Select your administrative portal to sign in, or submit a new college registration for Super Admin approval."}
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {PORTALS.filter((p) => CONSULTANCY_ENABLED || !p.consultancyOnly).map((portal) => {
            const Icon = portal.icon;
            return (
              <Link
                key={portal.href}
                href={portal.href}
                className="group rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900">{portal.title}</h2>
                </div>
                <p className="mt-3 text-sm text-slate-600">{portal.description}</p>
                <p className="mt-4 text-xs font-semibold text-blue-600">
                  Open portal &rarr;
                </p>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-sm text-slate-600">
          <Link
            href="/login"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-blue-600 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/40"
          >
            Unified Sign In
          </Link>
          <Link
            href="/register/college"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-blue-600 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/40"
          >
            Register Your College
          </Link>
          {CONSULTANCY_ENABLED && (
            <Link
              href="/register/consultancy"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-blue-600 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/40"
            >
              Register Consultancy Partner
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
