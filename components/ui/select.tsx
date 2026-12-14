import * as React from "react";
import { cn } from "cn";
import { inputVariants } from "@/components/ui/input";

// The native element (so the keyboard, the phone's picker and e2e's selectOption all work) drawn with the system's
// arrow: the browser's own is hidden and a chevron in the muted ink sits in the right padding.
const ARROW = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6b6b76" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>', // design-colours: allow (a CSS background image cannot read a theme token; a mid grey that shows on the light and the dark card)
)}")`;

function Select({
  className,
  size = "md",
  style,
  ...props
}: Omit<React.ComponentProps<"select">, "size"> & { size?: "sm" | "md" }) {
  return (
    <select
      data-slot="select"
      className={cn(
        inputVariants({ size }),
        "appearance-none bg-[position:right_0.5rem_center] bg-no-repeat pr-8 text-ellipsis",
        className,
      )}
      style={{ backgroundImage: ARROW, ...style }}
      {...props}
    />
  );
}

export { Select };
