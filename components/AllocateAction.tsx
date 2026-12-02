"use client";

import { useActionState, useEffect, useRef } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";

/**
 * The quiet Allocate at the end of an Allocation row. The row's division picker sits in its own column and joins this
 * form through `form={id}`, so the list stays one line per student.
 */
export function AllocateAction({
  id,
  enrolmentId,
  action,
}: {
  id: string;
  enrolmentId: string;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  // the toast is raised when the action returns: a success revalidates the page and removes this row
  const [state, run, pending] = useActionState(async (prev: ActionResult | undefined, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) toast(result.message ?? "Done.");
    return result;
  }, undefined);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => alert.current?.focus(), [state]);
  return (
    <form id={id} action={run} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name={`enrolment.${enrolmentId}`} value="on" />
      <Button variant="ghost" size="sm" pending={pending}>
        Allocate
      </Button>
      {state?.ok === false && (
        <Alert tone="danger" refusal ref={alert}>
          {state.error.message}
        </Alert>
      )}
    </form>
  );
}
