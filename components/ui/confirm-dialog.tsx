"use client";

import type { ReactNode, RefObject } from "react";
import { AlertDialog } from "radix-ui";
import { Button } from "@/components/ui/button";

/** The dialog surface, shared with the page-level `Dialog`: 8 px corners and the dialog shadow; on a phone a sheet from the foot of the screen, whose buttons share its width. */
export const dialogSurface =
  "rounded-lg border bg-card p-5 text-foreground shadow-[var(--shadow-dialog)] max-md:mb-0 max-md:w-full max-md:max-w-none max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0 max-md:pb-[calc(1.25rem+var(--inset-bottom))] max-md:[&_:has(>button[type=submit])>:is(a,button)]:w-full max-md:[&_:has(>button[type=submit])>:is(a,button)]:flex-1";

/**
 * A question, what will happen, one confirm and one way out. `danger` paints the confirm red for what cancels
 * something. Focus starts on the way out, so Enter never confirms by accident; Esc is the way out too.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirm,
  cancel = "Cancel",
  danger = false,
  onConfirm,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will happen. */
  children?: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  onConfirm: () => void;
  /** Where focus goes when the dialog closes: it has no trigger of its own, so Radix would drop it on <body>. */
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-foreground/40" />
        <AlertDialog.Content
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            returnFocus?.current?.focus();
          }}
          className={`fixed z-50 max-h-[calc(100dvh-var(--inset-top)-2rem)] overflow-y-auto max-md:inset-x-0 max-md:bottom-0 max-md:animate-in max-md:slide-in-from-bottom-8 md:top-1/2 md:left-1/2 md:w-[min(28rem,calc(100%-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 ${dialogSurface}`}
        >
          <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-base text-muted-foreground">{children}</div>
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2 max-md:*:flex-1">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary">{cancel}</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>
                {confirm}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
