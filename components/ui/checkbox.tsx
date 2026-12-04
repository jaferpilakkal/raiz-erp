import * as React from "react";
import { cn } from "cn";

// The native element, 16 px, in a 24 px target with its label beside it. `className` goes to the target, the rest to
// the input. Without a label (a row's select box) the input carries its own `aria-label`.
// the ring is the control edge (--input, 3.4:1 on white) the native box lacks when unticked
export const box = "size-4 shrink-0 rounded-[3px] accent-primary ring-1 ring-input disabled:opacity-50";

function Checkbox({
  label,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & { label?: React.ReactNode }) {
  // no label: the input is named by its own aria-label, so it has no label element (a label may not nest)
  if (label == null)
    return (
      <span data-slot="checkbox" className={cn("inline-flex size-6 items-center justify-center", className)}>
        <input type="checkbox" className={box} {...props} />
      </span>
    );
  return (
    <label data-slot="checkbox" className={cn("inline-flex min-h-6 items-center gap-2 text-sm", className)}>
      <input type="checkbox" className={box} {...props} />
      <span>{label}</span>
    </label>
  );
}

export { Checkbox };
