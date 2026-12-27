import Image from "next/image";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";

/**
 * "Nothing here yet": one sentence, and an optional action. `centered` is for a whole list with nothing in it: the pale
 * root mark over the sentence; on a phone's surface, where it is a part of a page, the sentence alone. Not the dash for one missing value; that is `Empty`.
 */
export function EmptyState({
  children,
  action,
  centered = false,
}: {
  children: ReactNode;
  action?: ReactNode;
  centered?: boolean;
}) {
  return (
    <div
      className={
        centered
          ? "flex flex-col items-center gap-3 px-4 py-10 text-center whitespace-normal max-md:py-6 max-md:in-[[data-surface]]:items-start max-md:in-[[data-surface]]:p-0 max-md:in-[[data-surface]]:text-left"
          : "flex flex-wrap items-center gap-3"
      }
    >
      {centered && (
        <Image
          src="/brand/mark-lilac.png"
          alt=""
          width={64}
          height={64}
          className="max-md:in-[[data-surface]]:hidden"
        />
      )}
      <p className="max-w-prose text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

/** A list with nothing in it says why: `none` when that is simply so, or that the filters hide it, with the way out. */
export function EmptyList({
  what,
  none,
  applied,
  clearHref,
}: {
  /** What the list holds: "forms", "students". */
  what: string;
  none: string;
  /** The filters that are on. */
  applied: readonly unknown[];
  clearHref?: string;
}) {
  if (!applied.length) return <EmptyState centered>{none}</EmptyState>;
  return (
    <EmptyState
      centered
      action={
        clearHref && (
          // not a Link: the reload is what puts the dropdowns back to "All", as in the filter bar
          <a href={clearHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Clear filters
          </a>
        )
      }
    >
      No {what} match these filters.
    </EmptyState>
  );
}
