import * as React from "react";
import { cn } from "cn";

// A labelled control (docs/plans/ui-redesign.md §6): the label above, a required mark exactly when `required`, a hint
// and an error under it. The label wraps its control, so it names the control with or without an `id`. The mark is
// hidden from assistive technology and from the label's name. A hint and an error reach the control through
// `aria-describedby`, and an error also sets `aria-invalid`. `required` here only draws the mark: put `required` on the
// control too, which is what the browser and the server check.
function Field({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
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

  return (
    <div data-slot="field" className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="flex flex-col gap-1 text-sm">
        <span className="font-medium">
          {label}
          {required && (
            <span aria-hidden="true" className="ml-1 text-destructive">
              *
            </span>
          )}
        </span>
        {control}
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export { Field };
