"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEventHandler, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";

/** A form for an ordinary workflow button (not behind the lock switch) that shows the action's result. */
export function ActionForm({
  action,
  submit,
  children,
  id,
  primary = false,
  danger = false,
  className = "flex flex-wrap items-center gap-2 text-sm",
  refusalLinks,
  after,
  toastLink,
  onSubmit,
  keeps = false,
  clearOnChange = false,
  closeOnSuccess,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  submit: string;
  children?: ReactNode;
  /** Lets inputs elsewhere on the page join this form (`form="<id>"`), like screen 4's row checkboxes. */
  id?: string;
  primary?: boolean;
  /** The button rejects or cancels something: drawn in red. */
  danger?: boolean;
  /** Replaces the form's layout classes (a summary column, say). */
  className?: string;
  /** A link shown with a refusal of that code, to where it is put right (F3's missing TRN → Masters). */
  refusalLinks?: Record<string, { href: string; label: string }>;
  /** Drawn and tabbed to after the submit button (a Cancel link beside Save). */
  after?: ReactNode;
  /** A link the success toast offers, worked out from the submitted form (the division a bulk allocation went to). */
  toastLink?: (form: FormData) => { href: string; label: string } | undefined;
  /** Sees the submit before the action runs; `preventDefault()` holds it back (F3 asks before paying ahead). */
  onSubmit?: FormEventHandler<HTMLFormElement>;
  /** Holds its fields in state: React's reset after the action is refused, so a refusal keeps what was chosen too. */
  keeps?: boolean;
  /** Hide a previous refusal as soon as a new attempt starts. */
  clearOnChange?: boolean;
  /** A URL dialog with this same return address closes before the success toast. */
  closeOnSuccess?: string;
}) {
  // the toast is raised when the action returns, not from an effect: a successful action often revalidates the page
  // and removes this very form, and an effect would never run
  const router = useRouter();
  const [dismissed, dismiss] = useState<ActionResult>();
  const self = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState(async (prev: ActionResult | undefined, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) {
      if (closeOnSuccess) {
        const dialog = self.current?.closest("dialog");
        // Dialog's onClose restores the URL. Revalidation may already have removed it.
        if (dialog?.open) dialog.close();
        else router.replace(closeOnSuccess, { scroll: false });
      }
      // on a phone the sheet it stands in has done its work, and would cover the toast; elsewhere it is not open
      self.current?.closest<HTMLElement>("[data-sheet]")?.hidePopover?.();
      toast(result.message ?? "Done.", toastLink?.(form));
    }
    return result;
  }, undefined);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => alert.current?.focus(), [state]); // a refusal takes focus, so it is heard and seen
  return (
    <form
      ref={self}
      id={id}
      action={run}
      onSubmit={onSubmit}
      onChange={clearOnChange ? () => dismiss(state) : undefined}
      onClick={
        clearOnChange
          ? (e) => {
              if (e.target instanceof Element && e.target.closest("[data-clear-refusal]")) dismiss(state);
            }
          : undefined
      }
      onReset={keeps ? (e) => e.preventDefault() : undefined}
      className={className}
    >
      {children}
      <Button variant={danger ? "danger" : primary ? "primary" : "secondary"} pending={pending}>
        {submit}
      </Button>
      {after}
      {state?.ok === false && state !== dismissed && (
        <Alert tone="danger" refusal ref={alert}>
          {state.error.message}
          {refusalLinks?.[state.error.code] && (
            <>
              {" "}
              <Link href={refusalLinks[state.error.code]!.href} className="font-semibold underline">
                {refusalLinks[state.error.code]!.label}
              </Link>
            </>
          )}
        </Alert>
      )}
    </form>
  );
}
