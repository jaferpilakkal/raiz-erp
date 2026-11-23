import type { InputHTMLAttributes, ReactNode } from "react";

export const inputClass = "w-full rounded-lg border px-3 py-2 aria-invalid:border-destructive";
/** A checkbox or radio with its label, inline: a 40 px row, so it is easy to hit. */
export const choiceClass = "mr-5 inline-flex min-h-10 items-center gap-2";
/** The question of a group of checkboxes or radios. */
export const legendClass = "mb-1 text-sm font-medium";
/** A file picker whose button is drawn like an outline button. */
export const fileClass =
  "text-sm text-muted-foreground file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-lg file:border file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground hover:file:border-primary hover:file:text-primary";

/** A labelled value: read-only in a locked view, wrapping an input in an unlocked one. */
export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

/** The stored "+971500000000" as typed into a PhoneInput: without the code. */
export const localPhone = (v: string | null | undefined) => (v ?? "").replace(/^\+971/, "");

/**
 * A phone typed without its country code, which sits in a picker beside it (owner, 23 Nov 2026). The surrounding
 * label needs `htmlFor` the input's `id`, or it would name the picker. UAE is the only code for now and the picker is
 * not submitted: the server adds +971 (lib/validators/application.ts).
 */
export function PhoneInput({
  className = inputClass,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { id: string }) {
  return (
    <span className="flex gap-2">
      <select aria-label="Country code" defaultValue="+971" className={`${className} w-auto! shrink-0`}>
        <option value="+971">UAE +971</option>
      </select>
      <input type="tel" placeholder="50 000 0000" {...input} className={`${className} min-w-0 flex-1`} />
    </span>
  );
}
