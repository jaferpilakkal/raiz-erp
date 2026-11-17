import { env } from "@/lib/env";

/** Whole dirhams: 9655 → "9,655" (standards §2). */
export const formatAed = (n: number) => n.toLocaleString("en-US");

/** "2027-12-01" → "1 Dec 2027". A calendar date has no time zone, so it is read as UTC midnight. */
export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** A moment, shown in the display time zone (Asia/Dubai): "14 Nov 2026, 13:05". */
export const formatDateTime = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: env().APP_TIMEZONE,
  });
