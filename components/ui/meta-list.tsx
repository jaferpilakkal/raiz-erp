import { Children, type ReactNode } from "react";

/**
 * Short facts of one kind on one line (institution, grade, year). It draws the separators; callers never type one. Each
 * hangs in the gap before its fact, so on a fact that wraps to a new line it falls outside the list and is clipped.
 * A fact marked `data-desk` is left out on a phone, where the page says it elsewhere (ADR-064).
 */
export function MetaList({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-baseline gap-x-5 overflow-x-clip text-xs text-subtle-foreground">
      {items.map((item, i) => (
        <li key={i} className="relative max-md:has-[>[data-desk]]:hidden">
          {i > 0 && (
            <span aria-hidden="true" className="absolute -left-5 w-5 text-center">
              &middot;
            </span>
          )}
          {item}
        </li>
      ))}
    </ul>
  );
}
