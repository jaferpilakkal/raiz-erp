"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { ActionResult } from "@/lib/actions/auth";

/** A form for an ordinary workflow button (not behind the lock switch) that shows the action's result. */
export function ActionForm({
  action,
  submit,
  children,
}: {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  submit: string;
  children?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => alert.current?.focus(), [state]); // a refusal takes focus, so it is heard and seen
  return (
    <form action={run} className="flex flex-wrap items-center gap-2 text-sm">
      {children}
      <button disabled={pending} className="rounded border px-3 py-1 disabled:opacity-50">
        {submit}
      </button>
      {state?.ok === false && (
        <p ref={alert} tabIndex={-1} role="alert" className="text-red-700">
          {state.error.message}
        </p>
      )}
      {state?.ok && <p role="status">Done.</p>}
    </form>
  );
}
