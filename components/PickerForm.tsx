"use client";

import type { ComponentProps } from "react";

/**
 * Pickers that reload the page as soon as one changes. A new institution drops the grade and division picked under
 * the old one, so the lists that come back are that institution's own (the server falls back to its first grade). A
 * new school year drops the division, which is one year's.
 */
export function PickerForm(props: ComponentProps<"form">) {
  return (
    <form
      method="get"
      {...props}
      onChange={(e) => {
        const q = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string") q.set(k, v);
        const changed = (e.target as Element).getAttribute("name");
        if (changed === "institution") q.delete("grade");
        if (changed === "institution" || changed === "year") q.delete("division");
        location.search = q.toString();
      }}
    />
  );
}
