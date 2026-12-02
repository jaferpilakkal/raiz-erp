import type { ReactNode } from "react";

/** The labelled pickers that set what a list is about (institution, year), under the header (plan §7). */
export function ScopeBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {children}
    </div>
  );
}
