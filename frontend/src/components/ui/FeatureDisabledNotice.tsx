"use client";

import React from "react";
import Link from "next/link";
import { ShieldOff } from "lucide-react";

export function FeatureDisabledNotice({
  title = "Feature Disabled",
  description = "This module is currently disabled by platform configuration.",
  backHref = "/",
  backLabel = "Return to Portal Hub",
}: {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{description}</p>
        <Link
          href={backHref}
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {backLabel}
        </Link>
      </div>
    </div>
  );
}

