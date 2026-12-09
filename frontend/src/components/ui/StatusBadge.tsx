"use client";

import React from "react";

type Variant = "success" | "warning" | "danger" | "info" | "neutral";

const VARIANT_MAP: Record<Variant, string> = {
  success: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  warning: "bg-amber-50 text-amber-700 ring-amber-600/20",
  danger: "bg-rose-50 text-rose-700 ring-rose-600/20",
  info: "bg-blue-50 text-blue-700 ring-blue-600/20",
  neutral: "bg-slate-100 text-slate-700 ring-slate-500/20",
};

function inferVariant(status: string): Variant {
  const normalized = status.toUpperCase();
  if (
    ["ACTIVE", "APPROVED", "CONFIRMED", "CAPTURED", "ENROLLED", "VERIFIED", "TRUE"].includes(
      normalized
    )
  ) {
    return "success";
  }
  if (
    ["PENDING", "PENDING_APPROVAL", "PENDING_PAYMENT", "UNDER_REVIEW", "UPCOMING", "AUTHORIZED"].includes(
      normalized
    )
  ) {
    return "warning";
  }
  if (
    ["REJECTED", "INACTIVE", "DEACTIVATED", "CANCELLED", "FAILED", "REVOKED", "SUSPENDED", "FALSE"].includes(
      normalized
    )
  ) {
    return "danger";
  }
  if (["SUBMITTED", "CREATED", "OPEN"].includes(normalized)) {
    return "info";
  }
  return "neutral";
}

export function StatusBadge({
  status,
  label,
  variant,
}: {
  status: string;
  label?: string;
  variant?: Variant;
}) {
  const resolvedVariant = variant ?? inferVariant(status);
  const displayLabel = label ?? status.replace(/_/g, " ");

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${VARIANT_MAP[resolvedVariant]}`}
    >
      {displayLabel}
    </span>
  );
}

