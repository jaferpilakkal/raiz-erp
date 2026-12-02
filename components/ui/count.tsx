import type { ReactNode } from "react";

/** A number beside a title or a tab: tabular, secondary ink. */
export function Count({ children }: { children: ReactNode }) {
  return <span className="text-sm font-normal text-muted-foreground tabular-nums">{children}</span>;
}
