"use client";

import type { ReactNode } from "react";

/**
 * Makes the named controls inside it reload the page with their values as the query, the way `PickerForm` does, but
 * around a `FilterBar` (which is itself the form): a filter applies when it is chosen (the owner, 9 Dec 2026). Typed
 * text waits for Search or Enter. A new institution drops the grade, division or class picked under the old one; on
 * the fee list a month drops the term and a term the month (ADR-041: one or the other).
 */
const DROPS: Record<string, string[]> = {
  institution: ["grade", "division", "class"],
  month: ["term"],
  term: ["month"],
};
export function ReloadOnChange({ children }: { children: ReactNode }) {
  return (
    <div
      onChange={(e) => {
        const t = e.target as HTMLElement;
        const form = t.closest("form");
        if (!form || !t.getAttribute("name")) return;
        if (t instanceof HTMLInputElement && (t.type === "text" || t.type === "search")) return;
        const q = new URLSearchParams();
        for (const [k, v] of new FormData(form)) if (typeof v === "string") q.set(k, v);
        for (const k of DROPS[t.getAttribute("name")!] ?? []) q.delete(k);
        location.search = q.toString();
      }}
    >
      {children}
    </div>
  );
}
