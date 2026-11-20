"use client";

import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import type { ActionResult } from "@/lib/actions/auth";
import { ConfirmFields } from "./ConfirmFields";

/**
 * Officer confirms, before the first Continue. "Continue to fees →" in the top bar submits this form
 * (form="officer-confirm"). Only a duplicate admission number is refused; the checks panel warns.
 */
export function OfficerConfirmForm({
  action,
  ...fields
}: Omit<ComponentProps<typeof ConfirmFields>, "errors"> & {
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  const [state, setState] = useState<ActionResult>();
  const [pending, start] = useTransition();
  const alert = useRef<HTMLParagraphElement>(null);
  const err = state && !state.ok ? state.error : null;

  useEffect(() => {
    alert.current?.focus();
    alert.current?.scrollIntoView({ block: "nearest" });
  }, [state]);

  return (
    <form
      id="officer-confirm"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return; // a second click while saving would only be refused as stale
        const data = new FormData(e.currentTarget);
        start(async () => setState(await action(undefined, data)));
      }}
    >
      <ConfirmFields {...fields} errors={err?.fields} />
      {err && (
        <p
          ref={alert}
          tabIndex={-1}
          role="alert"
          data-testid="confirm-error"
          className="text-sm font-medium text-destructive"
        >
          {err.message}
          {err.suggestion && ` Next free now: ${err.suggestion}.`}
        </p>
      )}
    </form>
  );
}
