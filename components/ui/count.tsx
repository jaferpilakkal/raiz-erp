import type { ReactNode } from "react";

/** A number beside a title or a tab: tabular, secondary ink. On a phone a tab's stands over its word, and is the larger. */
export function Count({ children, tab }: { children: ReactNode; tab?: boolean }) {
  return (
    <span
      className={`text-sm font-normal text-muted-foreground ${tab ? "max-md:text-base max-md:leading-5 max-md:font-semibold max-md:text-foreground max-md:in-[[aria-current=page]]:text-primary" : ""}`.trim()}
    >
      {children}
    </span>
  );
}
