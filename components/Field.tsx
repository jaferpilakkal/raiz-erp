import type { ReactNode } from "react";

export const inputClass = "w-full rounded-lg border px-3 py-2 aria-invalid:border-destructive";

/** A labelled value: read-only in a locked view, wrapping an input in an unlocked one. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
