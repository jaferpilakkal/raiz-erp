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
  items: { what: string; note: ReactNode; href: string }[];
  action?: string;
  testId: string;
}) {
  return (
    <ul className="grid gap-3" data-testid={testId}>
      {items.map((r) => (
        <li key={r.href + r.what} className="flex items-center justify-between gap-2">
          <span className="grid min-w-0 justify-items-start gap-1">
            <Badge role="warning">
              {/* a list of classes, or a year's name on a phone, takes more than a line */}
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
