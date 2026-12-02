"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";

const boxes = (form: string) => document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"]`);

/** The ☐ in a list's header: ticks or clears every enabled row box that belongs to the form `form`. */
export function SelectAll({ form, label }: { form: string; label: string }) {
  return (
    <Checkbox
      aria-label={label}
      onChange={(e) => {
        for (const box of boxes(form))
          if (!box.disabled && box.checked !== e.currentTarget.checked) {
            box.checked = e.currentTarget.checked;
            box.dispatchEvent(new Event("change", { bubbles: true })); // so the bulk bar counts it
          }
      }}
    />
  );
}

/**
 * The bar above a list that appears as soon as a row box of the form `form` is ticked: "3 selected" and the bulk
 * action(s) in `children`. It stays mounted, only hidden, so the action's form keeps existing for the row boxes and
 * keeps its result.
 */
export function BulkBar({ form, children }: { form: string; children: ReactNode }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const count = () => setCount([...boxes(form)].filter((b) => b.checked && !b.disabled).length);
    count();
    document.addEventListener("change", count);
    // a refresh after the action swaps the rows under the same boxes without a change event
    const watch = new MutationObserver(count);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
    return () => {
      document.removeEventListener("change", count);
      watch.disconnect();
    };
  }, [form]);
  return (
    <div
      role="region"
      aria-label="Selection"
      hidden={count === 0}
      className="flex min-h-10 items-center gap-4 rounded-md bg-accent px-3 text-sm [&[hidden]]:hidden"
    >
      <span className="font-medium tabular-nums" aria-live="polite">
        {count} selected
      </span>
      {children}
    </div>
  );
}
