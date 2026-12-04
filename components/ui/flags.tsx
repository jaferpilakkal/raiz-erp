"use client";

import { Popover } from "radix-ui";
import { Empty } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { FLAG_ORDER, FLAG_ROLE } from "@/components/ui/status-roles";
import { FLAG_LABEL, type Flag } from "@/lib/applications/flags";

/**
 * The Flags cell (plan 4.5): the most severe flag by name and "+n" for the rest; "+n" is a button that opens the
 * full list (click, tap or keyboard). No flags shows the empty dash. `withoutSibling` is for a list with its own Sibling
 * column.
 */
export function Flags({ flags, withoutSibling = false }: { flags: Flag[]; withoutSibling?: boolean }) {
  const shown = FLAG_ORDER.filter((f) => flags.includes(f) && !(withoutSibling && f === "sibling_to_verify"));
  if (!shown.length) return <Empty />;
  const rest = shown.length - 1;
  return (
    <span className="inline-flex items-center gap-2">
      <Badge role={FLAG_ROLE[shown[0]]}>{FLAG_LABEL[shown[0]]}</Badge>
      {rest > 0 && (
        <Popover.Root>
          <Popover.Trigger
            aria-label={`${rest} more ${rest === 1 ? "flag" : "flags"}`}
            className="rounded-sm text-xs text-muted-foreground tabular-nums underline-offset-4 hover:text-primary hover:underline"
          >
            +{rest}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="bottom"
              align="start"
              sideOffset={6}
              className="z-50 flex flex-col items-start gap-1.5 rounded-lg border bg-popover p-3 shadow-[var(--shadow-menu)]"
            >
              {shown.map((f) => (
                <Badge key={f} role={FLAG_ROLE[f]}>
                  {FLAG_LABEL[f]}
                </Badge>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </span>
  );
}
