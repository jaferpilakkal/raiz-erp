import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";

// shadcn's Button, sized and coloured for the Raiz design system (docs/design-system.md → Buttons). Focus is the
// global 3 px outline (app/globals.css), so no ring here. Each variant sets its own border colour, so
// `buttonVariants()` on a Link needs no class merge.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border bg-clip-padding font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-status-office",
        outline: "border-input bg-card text-foreground hover:border-primary hover:text-primary",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-border",
        ghost: "border-transparent text-foreground hover:bg-muted",
        destructive: "border-destructive/40 bg-card text-destructive hover:bg-status-closed-soft",
        link: "border-transparent px-0 text-primary underline underline-offset-4 hover:no-underline",
      },
      size: {
        default: "min-h-10 px-4 text-sm",
        sm: "min-h-8 px-3 text-sm",
        lg: "min-h-11 px-5 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** `pending`: the action is running, so the button is disabled and shows a spinner before its label (ADR-020). */
function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  pending = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    pending?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || pending}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {pending && <LoaderCircle aria-hidden="true" className="animate-spin" />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
