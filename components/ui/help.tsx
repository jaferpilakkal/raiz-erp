"use client";

import type { ReactNode } from "react";
import { Popover } from "radix-ui";
import { Tooltip } from "@/components/ui/tooltip";

const mark =
  "inline-grid size-5 shrink-0 place-items-center rounded-full border border-input bg-card text-xs font-semibold text-muted-foreground hover:border-primary hover:text-primary";

/** A `?` beside a label or title; its sentence shows on hover and on keyboard focus. `label` names what it explains. */
export function Hint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <button type="button" aria-label={`About ${label}`} className={mark}>
        <span aria-hidden="true">?</span>
      </button>
    </Tooltip>
  );
}

/** A `?` that opens a popover on click, for help longer than a sentence (`wide` for one that holds a table). Esc or a click outside closes it. */
export function Help({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <Popover.Root>
      <Tooltip content={`About ${label}`}>
        <Popover.Trigger asChild>
          <button type="button" aria-label={`Help: ${label}`} className={mark}>
            <span aria-hidden="true">?</span>
          </button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          className={`z-50 ${wide ? "w-[34rem]" : "w-80"} max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-[var(--shadow-menu)]`}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
