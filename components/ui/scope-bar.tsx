import type { ReactNode } from "react";

/**
 * The labelled pickers that set what a list is about (institution, year), under the header (plan §7). On a phone they
 * stand two to a row, and the first of an odd number takes a row of its own; the institution is the line under the
 * title (`data-scope`, app/globals.css).
 */
export function ScopeBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      data-scope=""
      className="flex flex-wrap items-end gap-2 max-md:grid max-md:grid-cols-2 max-md:[&_select]:w-full max-md:[&>:first-child:nth-last-child(odd)]:col-span-2"
    >
      {children}
    </div>
  );
}
