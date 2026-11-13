import type { ReactNode } from "react";

export const inputClass = "rounded border px-2 py-1";

/** A labelled value: read-only in a locked view, wrapping an input in an unlocked one. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-neutral-500">{label}</span>
      {children}
    </label>
  );
}
