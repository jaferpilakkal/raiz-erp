"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import type { ActionResult } from "@/lib/actions/auth";

/** Y9's window, for a child who waits after the year's end. `reRegisterHref` is null while there is nowhere to go. */
export function DecideChild({
  name,
  firstName,
  from,
  closeHref,
  reRegisterHref,
  action,
}: {
  name: string;
  firstName: string;
  /** The year's last day, "31 March". */
  from: string;
  closeHref: string;
  reRegisterHref: string | null;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(!reRegisterHref);
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <Dialog title={`${name}: what happens now?`} closeHref={closeHref} closeButton={false}>
      <DialogForm
        submit="Save"
        closeHref={closeHref}
        onSubmit={(e) => {
          if (leaving) return;
          // nothing is saved here: the parent's page does
          e.preventDefault();
          router.push(reRegisterHref!);
        }}
        action={async (prev, form) => {
          const result = await action(prev, form);
          setErrors(result.ok ? {} : (result.error.fields ?? {}));
          return result;
        }}
      >
        {reRegisterHref ? (
          <fieldset className="flex flex-wrap gap-x-6">
            <legend className="sr-only">What happens now</legend>
            <Radio
              name="choice"
              label="Re-register for the parent"
              checked={!leaving}
              onChange={() => setLeaving(false)}
            />
            <Radio name="choice" label="Not coming back" checked={leaving} onChange={() => setLeaving(true)} />
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">
            Not coming back is the only choice: there is no next grade or school year to re-register them in yet.
          </p>
        )}
        {leaving && (
          <>
            <Field label="Reason" required hint="Printed on the leaving certificate" error={errors.reason}>
              <Textarea name="reason" required maxLength={300} rows={2} />
            </Field>
            <p className="text-sm text-muted-foreground">
              {firstName} becomes Alumni from {from} and gets a leaving certificate.
            </p>
          </>
        )}
      </DialogForm>
    </Dialog>
  );
}
