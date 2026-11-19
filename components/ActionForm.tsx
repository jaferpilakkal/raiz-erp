"use client";

import { LoaderCircle } from "lucide-react";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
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
      <button
        disabled={pending}
        className={`inline-flex items-center gap-1.5 rounded px-3 py-1 disabled:opacity-50 ${primary ? "bg-primary text-white" : "border"}`}
      >
        {pending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        {submit}
      </button>
      {state?.ok === false && (
        <p ref={alert} tabIndex={-1} role="alert" className="text-red-700">
          {state.error.message}
        </p>
      )}
      {state?.ok && <p role="status">{state.message ?? "Done."}</p>}
    </form>
  );
}
