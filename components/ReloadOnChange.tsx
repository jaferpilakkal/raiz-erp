"use client";

import type { ReactNode } from "react";

/**
 * Makes the named controls inside it reload the page with their values as the query, the way `PickerForm` does, but
 * around a `FilterBar` (which is itself the form). A new institution drops the grade and division picked under the old one.
 */
export function ReloadOnChange({ children }: { children: ReactNode }) {
  return (
    <div
      onChange={(e) => {
        const t = e.target as HTMLElement;
        const form = t.closest("form");
        if (!form || !t.getAttribute("name")) return;
        const q = new URLSearchParams();
        for (const [k, v] of new FormData(form)) if (typeof v === "string") q.set(k, v);
        if (t.getAttribute("name") === "institution") {
          q.delete("grade");
          q.delete("division");
        }
        location.search = q.toString();
      }}
    >
      {children}
    </div>
  );
}
