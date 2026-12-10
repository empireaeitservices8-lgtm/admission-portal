"use client";

import React from "react";

export function StatCard({
  label,
  value,
  subtitle,
  hint,
  trend,
  icon: Icon,
  accent = "blue",
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  hint?: string;
  trend?: string;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: "blue" | "emerald" | "amber" | "violet" | "rose";
}) {
  const accentStyles = {
    blue: "bg-blue-50 text-blue-600 ring-1 ring-blue-600/10",
    emerald: "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10",
    amber: "bg-amber-50 text-amber-600 ring-1 ring-amber-600/10",
    violet: "bg-violet-50 text-violet-600 ring-1 ring-violet-600/10",
    rose: "bg-rose-50 text-rose-600 ring-1 ring-rose-600/10",
  }[accent];

  const resolvedSubtitle = subtitle ?? hint;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          {resolvedSubtitle && (
            <p className="mt-1 text-xs text-slate-500">{resolvedSubtitle}</p>
          )}
          {trend && (
            <p className="mt-2 inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {trend}
            </p>
          )}
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accentStyles}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

