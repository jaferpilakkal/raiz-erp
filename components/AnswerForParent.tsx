"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import type { ActionResult } from "@/lib/actions/auth";

/** "Who said so, and how" on its way to the page the window opens: never in an address, nor kept on the device. */
let onItsWay: { enrolmentId: string; who: string } | null = null;
/** Taken once, by the page of that child. */
export function takeSaidSo(enrolmentId: string) {
  const typed = onItsWay;
  onItsWay = null;
  return typed?.enrolmentId === enrolmentId ? typed.who : null;
}

/** Y5's window: the office answers for a parent who calls. `action` records "Not coming back". */
export function AnswerForParent({
  enrolmentId,
  name,
  closeHref,
  action,
}: {
  enrolmentId: string;
  name: string;
  closeHref: string;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <Dialog title={`Answer for ${name}`} closeHref={closeHref} closeButton={false}>
      <DialogForm
        submit="Continue"
        closeHref={closeHref}
        onSubmit={(e) => {
          if (leaving) return;
          // "Re-register" saves nothing here: the parent's page does
          e.preventDefault();
          const who = String(new FormData(e.currentTarget).get("saidSo")).trim();
          if (!who) return setErrors({ saidSo: "Say who said so, and how" });
          onItsWay = { enrolmentId, who };
          router.push(`/re-registration/${enrolmentId}`);
        }}
        action={async (prev, form) => {
          const result = await action(prev, form);
          setErrors(result.ok ? {} : (result.error.fields ?? {}));
          return result;
        }}
      >
        <fieldset className="flex flex-wrap gap-x-6">
          <legend className="sr-only">Answer</legend>
          <Radio name="choice" label="Re-register" checked={!leaving} onChange={() => setLeaving(false)} />
          <Radio name="choice" label="Not coming back" checked={leaving} onChange={() => setLeaving(true)} />
        </fieldset>
        <Field label="Who said so, and how" required error={errors.saidSo}>
          <Input name="saidSo" required maxLength={300} />
        </Field>
        {leaving ? (
          <Field label="Reason" required hint="Printed on the leaving certificate" error={errors.reason}>
            <Textarea name="reason" required maxLength={300} rows={2} />
          </Field>
        ) : (
          <p className="text-sm text-muted-foreground">
            Re-register opens the same page the parent sees, to change what is different.
          </p>
        )}
      </DialogForm>
    </Dialog>
  );
}
