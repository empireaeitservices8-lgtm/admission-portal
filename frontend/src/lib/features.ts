/**
 * Feature toggle for consultancy modules across the UI.
 * Set NEXT_PUBLIC_CONSULTANCY_ENABLED=true in frontend/.env.local to re-enable.
 */
export const CONSULTANCY_ENABLED =
  process.env.NEXT_PUBLIC_CONSULTANCY_ENABLED === "true";

