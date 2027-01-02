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
  everyWidth = false,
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
  /** The way back leads to another page than the list beside the record, so a desktop shows it too. */
  everyWidth?: boolean;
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
          data-back=""
          className={
            everyWidth
              ? "md:flex md:items-center md:gap-1 md:justify-self-start md:text-sm md:text-primary md:[&_svg]:size-4"
              : "md:hidden"
          }
        >
          <ChevronLeft aria-hidden="true" className="size-6 shrink-0" />
          <span className="truncate">{back.label}</span>
          <LinkPending />
        </Link>
      )}
      {children}
    </div>
  );
}
