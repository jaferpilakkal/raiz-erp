import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";

// shadcn's Button, sized and coloured for the Raiz design system (docs/design-system.md → Buttons). Heights follow
// the plan's §4.6: `sm` 32 px (filter bars, table rows), `md` 36 px (forms, the default), `lg` 44 px (the comfortable
// density: the parent form and the sign-in screens), `icon` 32 px square; on a phone every one is 44 px (ADR-062) and
// gives way under the finger, and the quieter ones are a soft fill without an edge, white on the page's ground and lilac on a
// surface (`--soft`, ADR-064). Focus is the global 3 px outline
// (app/globals.css), so no ring here. Each variant sets its own border colour, so `buttonVariants()` on a Link needs
// no class merge. `link` is text: it takes no height, ignores `size` and wraps (so `whitespace-nowrap` is per variant).
const base = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border bg-clip-padding font-semibold transition-colors select-none max-md:active:opacity-70 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: "whitespace-nowrap border-transparent bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary:
          "whitespace-nowrap border-input bg-card text-foreground hover:border-primary hover:text-primary max-md:border-transparent max-md:bg-(--soft)",
        outline: "whitespace-nowrap border-primary/40 bg-card text-primary hover:border-primary hover:bg-accent",
        ghost: "whitespace-nowrap border-transparent text-foreground hover:bg-muted",
        "ghost-danger": "whitespace-nowrap border-transparent text-destructive hover:bg-muted",
        danger:
          "whitespace-nowrap border-destructive/40 bg-card text-destructive hover:bg-status-danger-soft max-md:border-transparent max-md:bg-status-danger-soft",
        link: "max-md:min-h-11 rounded-sm border-transparent px-0 text-sm whitespace-normal text-primary underline underline-offset-4 hover:no-underline",
        icon: "whitespace-nowrap border-border bg-card text-muted-foreground hover:border-primary hover:text-primary aria-checked:border-primary aria-checked:text-primary max-md:border-transparent max-md:bg-(--soft)",
      },
      size: {
        sm: "min-h-8 px-3 text-sm max-md:min-h-11",
        md: "min-h-9 px-4 text-sm max-md:min-h-11",
        lg: "min-h-11 px-5 text-base",
        icon: "size-8 px-0 max-md:size-11",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonStyle = VariantProps<typeof base>;

function buttonVariants({ variant, size, className }: ButtonStyle & { className?: string } = {}) {
  // a link is text, so it has no height of its own
  return base(variant === "link" ? { variant, size: null, className } : { variant, size, className });
}

/** `pending`: the action is running, so the button is disabled and shows a spinner before its label (ADR-020). */
function Button({
  className,
  variant = "primary",
  size = "md",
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
