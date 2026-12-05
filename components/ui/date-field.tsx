"use client";

import * as React from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "cn";
import { inputVariants } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

// A date as people read it ("1 Dec 2026"), never the PC's own format. The native `<input type="date">` is still the
// control: it holds the value, takes the name, id, label, min, max and required, and is typed into with ISO dates
// (e2e) or picked from the browser's calendar. While it has no focus it lies invisibly over the text
// that is shown (the date, or the muted example "e.g. 14 Mar 2021" when empty, never the browser's mm/dd/yyyy); while
// focused it shows itself, so typing a day or month is seen as it happens. The shown
// text is read back from the input after a form reset (a refused ActionForm resets its fields) and when the default
// changes, so it never shows a date that is not the one that will be sent.
const EXAMPLE = `e.g. ${formatDate("2021-03-14")}`;

function DateField({
  className,
  size = "md",
  defaultValue,
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> & { size?: "sm" | "md" }) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [own, setOwn] = React.useState(String(defaultValue ?? ""));
  const [focused, setFocused] = React.useState(false);
  // a date typed in part has no value yet: it stays in view rather than hide under the example
  const [partial, setPartial] = React.useState(false);
  const shown = value !== undefined ? String(value) : own;

  React.useEffect(() => {
    const input = ref.current;
    if (!input) return;
    setOwn(input.value);
    const form = input.form;
    if (!form) return;
    // the reset event fires before the fields take their defaults back
    const onReset = () =>
      setTimeout(() => {
        setOwn(input.value);
        setPartial(false);
      });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  const masked = !focused && !partial;
  return (
    <span
      data-slot="date-field"
      className={cn(
        inputVariants({ size }),
        "relative flex min-w-36 items-center justify-between gap-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-aria-invalid:border-destructive",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("truncate", !masked && "invisible", masked && !shown && "text-muted-foreground")}
      >
        {shown ? formatDate(shown) : EXAMPLE}
      </span>
      <CalendarDays
        aria-hidden="true"
        className={cn("size-4 shrink-0 text-muted-foreground", !masked && "invisible")}
      />
      <input
        ref={ref}
        type="date"
        {...props}
        {...(value !== undefined ? { value } : { defaultValue })}
        onChange={(e) => {
          setOwn(e.currentTarget.value);
          onChange?.(e);
        }}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          setPartial(e.currentTarget.validity.badInput);
          props.onBlur?.(e);
        }}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            // a browser without showPicker, or one that refuses: the field still takes typing
          }
        }}
        className={cn(
          "absolute inset-0 size-full min-h-0 cursor-pointer bg-transparent px-3 outline-none",
          masked && "opacity-0",
        )}
      />
    </span>
  );
}

export { DateField };
