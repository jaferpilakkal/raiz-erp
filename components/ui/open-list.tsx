import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "./badge";
import { buttonVariants } from "./button";

/** What is still open, a line each: the warning, a note under it, and the way to where it is settled (Y9, Y11). */
export function OpenList({
  items,
  action = "Open",
  testId,
}: {
  items: { what: ReactNode; note: ReactNode; href: string }[];
  action?: string;
  testId: string;
}) {
  return (
    // no wider than its drawing's box, so the way there stays beside its line
    <ul className="grid max-w-2xl gap-3" data-testid={testId}>
      {items.map((r, i) => (
        <li key={i} className="flex items-center justify-between gap-2">
          <span className="grid min-w-0 justify-items-start gap-1">
            <Badge role="warning">
              {/* a list of classes, or a line on a phone, takes more than one */}
              <span className="whitespace-normal">{r.what}</span>
            </Badge>
            <span className="text-xs text-muted-foreground">{r.note}</span>
          </span>
          <Link prefetch={false} href={r.href} className={buttonVariants({ variant: "secondary" })}>
            {action}
          </Link>
        </li>
      ))}
    </ul>
  );
}
