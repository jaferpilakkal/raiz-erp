import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";

/**
 * A list and the record it opens on its own page (ADR-062). From `md` both are in view, as drawn; a phone shows one of
 * them: the list, or the record with the way back to it. `BesideRecord` is everything that gives way to the record.
 */
export function BesideRecord({ children }: { children: ReactNode }) {
  return (
    <div data-list="" className="contents">
      {children}
    </div>
  );
}

export function OpenRecord({
  id,
  back,
  chosen = true,
  testId,
  className = "",
  children,
}: {
  /** What a row's link points at (`#id`), so the record comes into view below desktop width. */
  id: string;
  /** The list: where the way back leads, and what it is called. Without it the record stays under its list. */
  back?: { href: string; label: string };
  /** False while the page shows a first record nobody picked: a phone then shows the list. */
  chosen?: boolean;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      data-record={back && (chosen ? "chosen" : "first")}
      data-testid={testId}
      className={`grid min-w-0 scroll-mt-[calc(var(--bar)+1rem)] gap-5 ${className}`}
    >
      {back && (
        <Link
          prefetch={false}
          href={back.href}
          className="-my-2 -ml-1 inline-flex min-h-11 items-center gap-1 justify-self-start pr-3 text-sm font-semibold text-primary md:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          {back.label}
          <LinkPending />
        </Link>
      )}
      {children}
    </div>
  );
}
