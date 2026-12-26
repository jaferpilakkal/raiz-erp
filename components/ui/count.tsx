import type { ReactNode } from "react";

/** A number beside a title or a tab: tabular, secondary ink. On a phone a tab's stands in a small pill. */
export function Count({ children, tab }: { children: ReactNode; tab?: boolean }) {
  return (
    <span
      className={`text-sm font-normal text-muted-foreground ${tab ? "max-md:rounded-full max-md:bg-secondary max-md:px-1 max-md:min-w-5 max-md:text-center max-md:text-xs max-md:in-[[aria-current=page]]:bg-white/20" : ""}`.trim()}
    >
      {children}
    </span>
  );
}
