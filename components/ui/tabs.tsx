"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { Count } from "@/components/ui/count";
import { Tooltip } from "@/components/ui/tooltip";

export type TabItem = {
  /** A null href draws the tab without a link: a step that is not open yet. */
  href: string | null;
  label: ReactNode;
  /** A number after the label, in the `Count` style. */
  count?: ReactNode;
  /** Whether this is the current tab. Left out, the current path decides (the tab whose href equals it). */
  current?: boolean;
  /** Why a tab without a link is not open yet: shown on hover and focus. */
  hint?: string;
};

const TAB =
  "-mb-px inline-flex items-center gap-1.5 border-b-[3px] border-transparent h-10 px-3 whitespace-nowrap text-muted-foreground hover:text-primary aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-brand-deep";
// on a phone there is no line to stand on: a tray of equal places, the current one white, its number over its word
// (ADR-062, ADR-064)
const PHONE =
  "max-md:mb-0 max-md:h-auto max-md:min-h-11 max-md:min-w-0 max-md:flex-col-reverse max-md:justify-center max-md:rounded-md max-md:border-0 max-md:gap-0 max-md:px-1 max-md:py-1 max-md:text-center max-md:leading-4.5 max-md:text-xs max-md:whitespace-normal max-md:active:opacity-70 max-md:aria-[current=page]:bg-card max-md:aria-[current=page]:text-primary";
// how many stand in a row: up to four in one, more in rows of three, or of four where that leaves none alone
const places = (n: number) =>
  n <= 4
    ? ({ 1: "max-md:grid-cols-1", 2: "max-md:grid-cols-2", 3: "max-md:grid-cols-3" }[n] ?? "max-md:grid-cols-4")
    : n > 6
      ? "max-md:grid-cols-4"
      : "max-md:grid-cols-3";
// a step not open yet is an inactive control, which WCAG 1.4.3 exempts from the contrast minimum
const INACTIVE =
  "-mb-px inline-flex h-10 items-center border-b-[3px] border-transparent px-3 whitespace-nowrap text-neutral-400"; // design-colours: allow

/**
 * A row of tabs, each a link; the current one carries `aria-current="page"`. The row wraps rather than scrolls, so it
 * never grows a scrollbar of its own; on a phone it is a tray with a place of the same size for each.
 */
export function Tabs({
  items,
  label,
  className = "",
  testId,
}: {
  items: TabItem[];
  label?: string;
  className?: string;
  testId?: string;
}) {
  const path = usePathname();
  return (
    <nav
      aria-label={label}
      data-testid={testId}
      className={`flex flex-wrap gap-x-1 border-b text-sm max-md:grid max-md:gap-1 max-md:rounded-lg max-md:border-b-0 max-md:bg-tray max-md:p-1 ${places(items.length)} ${className}`}
    >
      {items.map((t, i) =>
        t.href ? (
          <Link
            prefetch={false}
            key={t.href + i}
            href={t.href}
            aria-current={(t.current ?? path === t.href) ? "page" : undefined}
            className={`${TAB} ${PHONE}`}
          >
            {t.label}
            {t.count !== undefined && (
              <>
                {" "}
                <Count tab>{t.count}</Count>
              </>
            )}
            <LinkPending />
          </Link>
        ) : t.hint ? (
          <Tooltip key={i} content={t.hint}>
            <span tabIndex={0} aria-disabled="true" className={`${INACTIVE} ${PHONE} cursor-help`}>
              {t.label}
            </span>
          </Tooltip>
        ) : (
          <span key={i} aria-disabled="true" className={`${INACTIVE} ${PHONE}`}>
            {t.label}
          </span>
        ),
      )}
    </nav>
  );
}
