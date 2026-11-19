"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions/auth";

/** A form for an ordinary workflow button (not behind the lock switch) that shows the action's result. */
export function ActionForm({
  action,
  submit,
  children,
  id,
  primary = false,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  submit: string;
  children?: ReactNode;
  /** Lets inputs elsewhere on the page join this form (`form="<id>"`), like screen 4's row checkboxes. */
  id?: string;
  primary?: boolean;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => alert.current?.focus(), [state]); // a refusal takes focus, so it is heard and seen
  return (
    <form id={id} action={run} className="flex flex-wrap items-center gap-2 text-sm">
      {children}
      <Button variant={primary ? "default" : "outline"} pending={pending}>
        {submit}
      </Button>
      {state?.ok === false && (
        <p ref={alert} tabIndex={-1} role="alert" className="font-medium text-destructive">
          {state.error.message}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="font-medium text-status-ok">
          {state.message ?? "Done."}
        </p>
      )}
    </form>
  );
}
