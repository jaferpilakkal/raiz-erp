"use client";

import * as React from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "cn";
import { inputVariants } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

// A date as people read it ("1 Dec 2026"), never the PC's own format. The native `<input type="date">` is still the
// control: it holds the value, takes the name, id, label, min, max and required, and is typed into with ISO dates
// (e2e) or picked from the browser's calendar. It lies invisibly over the text that is shown; a click opens its picker.
function DateField({
  className,
  size = "md",
  defaultValue,
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> & { size?: "sm" | "md" }) {
  const [own, setOwn] = React.useState(String(defaultValue ?? ""));
  const shown = value !== undefined ? String(value) : own;
  return (
    <span
      data-slot="date-field"
      className={cn(
        inputVariants({ size }),
        "relative flex items-center justify-between gap-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-aria-invalid:border-destructive",
        className,
      )}
    >
      <span aria-hidden="true" className="truncate">
        {shown ? formatDate(shown) : ""}
      </span>
      <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <input
        type="date"
        {...props}
        {...(value !== undefined ? { value } : { defaultValue })}
        onChange={(e) => {
          setOwn(e.currentTarget.value);
          onChange?.(e);
        }}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            // a browser without showPicker, or one that refuses: the field still takes typing
          }
        }}
        className="absolute inset-0 size-full min-h-0 cursor-pointer opacity-0 outline-none"
      />
    </span>
  );
}

export { DateField };
