import type { ReactNode } from "react";

export const inputClass = "w-full rounded-lg border px-3 py-2 aria-invalid:border-destructive";
/** A checkbox or radio with its label, inline: a 40 px row, so it is easy to hit. */
export const choiceClass = "mr-5 inline-flex min-h-10 items-center gap-2";
/** The question of a group of checkboxes or radios. */
export const legendClass = "mb-1 text-sm font-medium";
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
