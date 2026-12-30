import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Empty } from "@/components/ui/empty";

const COLS = { 1: "grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const;

// a phone number or a date keeps its line on a phone, and a long label wraps beside whatever it names
const short = (value: ReactNode) => typeof value === "string" && value.length <= 20;

/**
 * Label and value pairs. By default the label sits above its value, laid out in `columns` (1 to 3); `inline` puts the
 * label on the left, for settings. A missing value shows the empty mark. On a phone each is a line, the label left and
 * the value right, and what is missing is named in one line under them (`data-missing`, app/globals.css; ADR-064); a
 * value of many words is `long`, and keeps its line under the label.
 */
export function DescriptionList({
  items,
  columns = 1,
  inline = false,
}: {
  /** `icon` shows in the new look alone (`data-look="v2"`, app/globals.css). */
  items: { label: string; value: ReactNode; long?: boolean; icon?: LucideIcon }[];
  columns?: 1 | 2 | 3;
  inline?: boolean;
}) {
  const none = (value: ReactNode) => value == null || value === "";
  const missing = items.filter((i) => none(i.value)).map((i) => i.label);
  return (
    <dl
      data-facts=""
      data-missing={missing.join(", ") || undefined}
      className={`grid gap-x-6 gap-y-3 ${inline ? "grid-cols-1" : COLS[columns]}`}
    >
      {items.map(({ label, value, long, icon: Icon }) => (
        <div
          key={label}
          data-long={long ? "" : undefined}
          className={`${long ? "" : "max-md:flex max-md:flex-row max-md:items-baseline max-md:justify-between max-md:gap-6"} ${none(value) ? "max-md:hidden" : ""} ${
            inline
              ? "grid grid-cols-1 gap-1 sm:grid-cols-[12rem_1fr] sm:items-baseline sm:gap-4"
              : "flex flex-col gap-1"
          }`}
        >
          <dt
            className={`text-xs text-muted-foreground ${short(value) || label.length > 24 ? "" : "max-md:shrink-0"} max-md:text-sm`}
          >
            {Icon && <Icon aria-hidden="true" data-part-icon="" className="hidden size-4 shrink-0" />}
            {label}
          </dt>
          {/* a long email wraps inside its column rather than running under the next one (live check, 23 Dec 2026) */}
          <dd
            className={`min-w-0 text-sm wrap-anywhere ${long ? "" : "max-md:text-right"} ${short(value) ? "max-md:shrink-0" : ""}`}
          >
            {none(value) ? <Empty /> : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
