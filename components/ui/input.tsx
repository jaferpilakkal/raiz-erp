import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// Text controls (docs/plans/ui-redesign.md §4.6): `md` 36 px is the default, `sm` 32 px sits in filter bars and table
// rows. The edge is the system's input grey and turns red when the control is refused (`aria-invalid`, which `Field`
// sets from its error). No font size here: the page's density sets it (app/globals.css), 16 px on a phone.
export const inputVariants = cva(
  "w-full min-w-0 rounded-lg border border-input bg-card px-3 py-1 disabled:opacity-50 aria-invalid:border-destructive",
  {
    variants: { size: { sm: "min-h-8 max-md:min-h-11", md: "min-h-9 max-md:min-h-11" } },
    defaultVariants: { size: "md" },
  },
);

type Size = NonNullable<VariantProps<typeof inputVariants>["size"]>;

function Input({ className, size = "md", ...props }: Omit<React.ComponentProps<"input">, "size"> & { size?: Size }) {
  return <input data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(inputVariants({ size: "md" }), "min-h-20 py-2", className)}
      {...props}
    />
  );
}

export { Input, Textarea };
