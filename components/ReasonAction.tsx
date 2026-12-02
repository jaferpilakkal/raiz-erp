"use client";

import type { ActionResult } from "@/lib/actions/auth";
import { Textarea } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "./ActionForm";

/** A workflow button that needs a note first (Request info, Reject): opens a small form under the button. */
export function ReasonAction({
  label,
  prompt,
  name,
  action,
}: {
  label: string;
  prompt: string;
  name: "note" | "reason";
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  return (
    <details className="relative">
      <summary
        className={`${buttonVariants({ variant: name === "reason" ? "danger" : "secondary" })} list-none [&::-webkit-details-marker]:hidden`}
      >
        {label}
      </summary>
      <div className="mt-2 rounded-xl border bg-card p-4 shadow-lg sm:absolute sm:right-0 sm:z-10 sm:w-80">
        <ActionForm action={action} submit={label} danger={name === "reason"}>
          <label className="flex w-full flex-col gap-1.5">
            <span className="font-medium">{prompt}</span>
            <Textarea name={name} required maxLength={1000} rows={3} />
          </label>
        </ActionForm>
      </div>
    </details>
  );
}
