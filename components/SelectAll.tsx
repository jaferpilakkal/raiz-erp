"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";

const boxes = (form: string) => document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"]`);

/** The ☐ in a list's header: ticks or clears every enabled row box that belongs to the form `form`. */
export function SelectAll({ form, label, disabled }: { form: string; label: string; disabled?: boolean }) {
  const id = useId();
  return (
    <>
      <Checkbox
        id={id}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => {
          for (const box of boxes(form))
            if (!box.disabled && box.checked !== e.currentTarget.checked) {
              box.checked = e.currentTarget.checked;
              box.dispatchEvent(new Event("change", { bubbles: true })); // so the bulk bar counts it
            }
        }}
      />
      {/* a phone's list has no header beside the box to say what it does; the box itself is named above */}
      <label htmlFor={id} aria-hidden="true" className="flex min-h-11 flex-1 items-center md:hidden">
        Select all
      </label>
    </>
  );
}

/**
 * The bar that floats at the foot of the window as soon as a row box of the form `form` is ticked: "3 selected" and the
 * bulk action(s) in `children`. It stays mounted, only hidden, so the action's form keeps existing for the row boxes and
 * keeps its result.
 */
export function BulkBar({ form, children }: { form: string; children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [result, setResult] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const count = () => {
      setCount([...boxes(form)].filter((b) => b.checked && !b.disabled).length);
      // a refused action resets the form (unticking every box) and shows its reason in the bar: keep that in view
      setResult(!!bar.current?.querySelector("[role=alert]"));
    };
    const afterReset = () => setTimeout(count); // the reset event fires before the boxes are cleared
    count();
    document.addEventListener("change", count);
    document.addEventListener("reset", afterReset, true);
    // a refresh after the action swaps the rows under the same boxes without a change event
    const watch = new MutationObserver(count);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
    return () => {
      document.removeEventListener("change", count);
      document.removeEventListener("reset", afterReset, true);
      watch.disconnect();
    };
  }, [form]);
  return (
    // the outer box keeps room under the list, so the bar never covers the last row
    <div hidden={count === 0 && !result} className="h-14">
      <div
        ref={bar}
        role="region"
        aria-label="Selection"
        className="fixed inset-x-4 bottom-[calc(var(--tabs)+1rem)] z-20 mx-auto flex max-h-[calc(100dvh-var(--bar)-var(--tabs)-2rem)] w-fit flex-wrap items-center gap-x-5 gap-y-2 overflow-y-auto rounded-lg bg-brand-deep py-2 pr-2 pl-5 text-sm text-white shadow-[var(--shadow-menu)] [--ring:var(--sidebar-ring)] lg:left-[15.5rem] [&_select]:bg-card [&_select]:text-foreground [&_button]:border-white [&_button]:bg-white [&_button]:text-brand-deep [&_button]:hover:border-brand-yellow [&_button]:hover:bg-brand-yellow" // design-scale: allow the bar floats
      >
        <span className="font-semibold tabular-nums" aria-live="polite">
          {count} selected
        </span>
        {children}
      </div>
    </div>
  );
}
