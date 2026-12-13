import * as React from "react";
import { cn } from "cn";

// A labelled control (docs/plans/ui-redesign.md §6): the label above, a required mark exactly when `required`, a hint
// and an error under it. The label wraps its control, so it names the control with or without an `id`. The mark is
// outside the label and hidden from assistive technology, so the label's name is its text alone. A hint and an error
// reach the control through `aria-describedby`, and an error also sets `aria-invalid`. `required` here only draws the
// mark: put `required` on the control too, which is what the browser and the server check.
function Field({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  aside,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** A small control at the end of the label's line ("Same as mobile"), outside the label. */
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const base = React.useId();
  const hintId = hint ? `${base}-hint` : undefined;
  const errorId = error ? `${base}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const control =
    describedBy && React.isValidElement<Record<string, unknown>>(children)
      ? React.cloneElement(children, {
          "aria-describedby": [children.props["aria-describedby"], describedBy].filter(Boolean).join(" "),
          ...(error ? { "aria-invalid": true } : {}),
        })
      : children;

  // The label wraps its control but not the mark: e2e and assistive technology read the label's text exactly as
  // written. `display: contents` lets the mark sit in the label's row of the grid while staying outside the element.
  return (
    <div data-slot="field" className={cn("grid grid-cols-[auto_1fr] content-start gap-y-1 text-sm", className)}>
      <label htmlFor={htmlFor} className="contents">
        <span className="col-start-1 row-start-1 font-semibold">{label}</span>
        <span className="col-span-2 row-start-2 flex flex-col gap-1">{control}</span>
      </label>
      {required && (
        <span aria-hidden="true" className="col-start-2 row-start-1 ml-1 text-destructive">
          *
        </span>
      )}
      {aside && <div className="col-start-2 row-start-1 self-end justify-self-end">{aside}</div>}
      {hint && (
        <p id={hintId} className="col-span-2 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="col-span-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export { Field };
