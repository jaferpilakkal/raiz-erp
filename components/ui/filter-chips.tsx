"use client";

import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";

/** A filter that is on: what it says, and the control of the bar it comes from. */
export type Applied = {
  text: string;
  name: string;
  /** The value that means "all" where leaving the control out of the address would mean something narrower. */
  all?: string;
};

/** What a list is narrowed by: each filter with its own way off, then "Clear" for all of them. */
export function FilterChips({ applied, clearHref }: { applied: Applied[]; clearHref?: string }) {
  const params = useSearchParams();
  const without = ({ name, all }: Applied) => {
    const q = new URLSearchParams(params ?? "");
    q.delete(name);
    if (all) q.set(name, all);
    return `?${q}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="max-md:sr-only">Showing</span>
      <ul className="flex flex-wrap gap-2">
        {applied.map((a) => (
          <li key={a.name}>
            {/* not a Link: the reload is what puts the dropdowns back to "All" */}
            <a
              href={without(a)}
              className="flex items-center gap-1 rounded-sm border border-border pr-1 pl-2 text-foreground hover:border-primary hover:text-primary max-md:min-h-9 max-md:rounded-lg max-md:bg-accent max-md:pr-2 max-md:pl-3 max-md:text-sm"
            >
              {a.text}
              <X aria-hidden="true" className="size-3 max-md:size-4" />
              <span className="sr-only">, remove this filter</span>
            </a>
          </li>
        ))}
      </ul>
      {clearHref && (
        <a
          href={clearHref}
          className="text-primary underline underline-offset-4 hover:no-underline max-md:inline-flex max-md:min-h-9 max-md:items-center max-md:px-1 max-md:text-sm"
        >
          Clear
        </a>
      )}
    </div>
  );
}
