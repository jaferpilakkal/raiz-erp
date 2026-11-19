"use client";

import type { ActionResult } from "@/lib/actions/auth";
import { ActionForm } from "./ActionForm";
import { inputClass } from "./Field";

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
      <summary className="cursor-pointer list-none rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted text-sm [&::-webkit-details-marker]:hidden">
        {label}
      </summary>
      <div className="mt-2 rounded border bg-white p-3 shadow-sm sm:absolute sm:right-0 sm:z-10 sm:w-80">
        <ActionForm action={action} submit={label}>
          <label className="flex w-full flex-col gap-1">
            <span>{prompt}</span>
            <textarea name={name} required maxLength={1000} rows={3} className={inputClass} />
          </label>
        </ActionForm>
      </div>
    </details>
  );
}
