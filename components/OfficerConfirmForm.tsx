"use client";

import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import type { ActionResult } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { ConfirmFields } from "./ConfirmFields";

/**
 * Officer confirms, before the first Continue. "Confirm and continue" in the top bar and the same button at the foot
 * of this panel submit this form (form="officer-confirm"). Only a duplicate admission number is refused; the checks panel warns.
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
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @min-[480px]:grid-cols-2">
          <ConfirmFields {...fields} errors={err?.fields} />
        </div>
      </div>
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
      <div className="-mx-4 -mb-4 flex gap-2 rounded-b-lg border-t bg-muted px-4 py-3">
        <Button pending={pending}>Confirm and continue</Button>
      </div>
    </form>
  );
}
