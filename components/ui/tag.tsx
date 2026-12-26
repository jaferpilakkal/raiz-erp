import type { ReactNode } from "react";

/** A neutral fact ("Current", "Main", "Inactive", "Full", "Added"): outlined, 4 px corners, 12 px. Not a status. */
export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-sm border px-1.5 text-xs whitespace-nowrap text-muted-foreground max-md:border-transparent max-md:bg-secondary">
      {children}
    </span>
  );
}
