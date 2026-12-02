"use client";

import type { ReactNode } from "react";
import { Tooltip as T } from "radix-ui";

/** The floating surface shared by the tooltip: one of the two shadows (docs/design-system.md → Surfaces). */
export const tooltipClass =
  "z-50 max-w-64 rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-[var(--shadow-menu)]";

/**
 * Text on hover and on keyboard focus. Wraps ONE focusable child (it is the trigger, so it keeps its own role and
 * name); while the text shows, the child's `aria-describedby` points at it, so it is announced.
 */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <T.Provider delayDuration={300} skipDelayDuration={0}>
      <T.Root>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content side="top" sideOffset={6} className={tooltipClass}>
            {content}
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
