import type { ReactNode } from "react";
import { Empty } from "@/components/ui/empty";

const COLS = { 1: "grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const;

/**
 * Label and value pairs. By default the label sits above its value, laid out in `columns` (1 to 3); `inline` puts the
 * label on the left, for settings. A missing value shows the empty mark.
 */
export function DescriptionList({
  items,
  columns = 1,
  inline = false,
}: {
  items: { label: string; value: ReactNode }[];
  columns?: 1 | 2 | 3;
  inline?: boolean;
}) {
  return (
    <dl className={`grid gap-x-6 gap-y-3 ${inline ? "grid-cols-1" : COLS[columns]}`}>
      {items.map(({ label, value }) => (
        <div
          key={label}
          className={inline ? "grid grid-cols-1 gap-1 sm:grid-cols-[12rem_1fr] sm:gap-4" : "flex flex-col gap-1"}
        >
          <dt className="text-xs text-muted-foreground">{label}</dt>
          {/* a long email wraps inside its column rather than running under the next one (live check, 23 Dec 2026) */}
          <dd className="min-w-0 text-sm wrap-anywhere">{value == null || value === "" ? <Empty /> : value}</dd>
        </div>
      ))}
    </dl>
  );
}
