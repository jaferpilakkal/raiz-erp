import type { ReactNode } from "react";

export const inputClass = "w-full rounded-lg border px-3 py-2 aria-invalid:border-destructive";
/** A file picker whose button is drawn like an outline button. */
export const fileClass =
  "text-sm text-muted-foreground file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-lg file:border file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground hover:file:border-primary hover:file:text-primary";

/** A labelled value: read-only in a locked view, wrapping an input in an unlocked one. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
