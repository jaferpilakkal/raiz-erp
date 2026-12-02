import type { ReactNode } from "react";

/**
 * "Nothing here yet": one sentence, and an optional action beside it (plan §6). `centered` is for a table's empty row,
 * inside a `<td colSpan>`. Not the dash for one missing value; that is `Empty`.
 */
export function EmptyState({
  children,
  action,
  centered = false,
}: {
  children: ReactNode;
  action?: ReactNode;
  centered?: boolean;
}) {
  const text = (
    <p className={centered ? "py-8 text-center text-sm text-muted-foreground" : "text-sm text-muted-foreground"}>
      {children}
    </p>
  );
  if (!action) return text;
  return (
    <div className={`flex flex-wrap items-center gap-3 ${centered ? "justify-center py-8" : ""}`}>
      <p className="text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}
