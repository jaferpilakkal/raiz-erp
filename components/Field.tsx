import type { InputHTMLAttributes } from "react";

/** What the parent admission form (not yet moved to components/ui, stage 12) and its phone box still use. */
export const inputClass = "w-full rounded-lg border px-3 py-2 aria-invalid:border-destructive";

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
