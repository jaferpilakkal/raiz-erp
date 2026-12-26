"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";

/**
 * The Allocate at the end of an Allocation row, there once a division is chosen. The row's division picker sits in its own column and joins this
 * form through `form={id}`, so the list stays one line per student.
 */
export function AllocateAction({
  id,
  enrolmentId,
  year,
  action,
}: {
  id: string;
  enrolmentId: string;
  /** The school year picked on the list: the action comes back to it. */
  year?: string;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  // the toast is raised when the action returns: a success revalidates the page and removes this row
  const [state, run, pending] = useActionState(async (prev: ActionResult | undefined, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) toast(result.message ?? "Done.");
    return result;
  }, undefined);
  // the row's division picker lives in another column and joins this form by id: follow its choice
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    const select = document.querySelector<HTMLSelectElement>(`select[form="${id}"]`);
    if (!select) return;
    const sync = () => setChosen(select.value !== "");
    sync();
    // a reset (React resets the form after its action) fires no change event: read the select once it has its default back
    const onReset = () => setTimeout(sync);
    select.addEventListener("change", sync);
    select.form?.addEventListener("reset", onReset);
    return () => {
      select.removeEventListener("change", sync);
      select.form?.removeEventListener("reset", onReset);
    };
  }, [id]);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => alert.current?.focus(), [state]);
  return (
    <form id={id} action={run} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name={`enrolment.${enrolmentId}`} value="on" />
      {year && <input type="hidden" name="year" value={year} />}
      {/* invisible, not unmounted: the column keeps its width, and nothing can focus or press it */}
      <Button
        variant="primary"
        size="sm"
        pending={pending}
        className={`max-md:w-full ${chosen ? "" : "invisible max-md:hidden"}`}
      >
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
