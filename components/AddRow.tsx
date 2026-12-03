"use client";

import { Plus } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * The last row of a table in a section's form: an "Add …" button that shows the blank row. The blank row's inputs are
 * in the form from the start (hidden until the button is pressed), so the form posts the same fields as it always did.
 * `cells` are the `<td>`s of the blank row; `colSpan` is the table's column count.
 */
export function AddRow({ label, colSpan, cells }: { label: string; colSpan: number; cells: ReactNode }) {
  const [shown, setShown] = useState(false);
  const row = useRef<HTMLTableRowElement>(null);
  return (
    <>
      <tr ref={row} hidden={!shown} className="border-b border-border [&>td]:px-3 [&>td]:py-1">
        {cells}
      </tr>
      {!shown && (
        <tr>
          <td colSpan={colSpan} className="px-2 py-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShown(true);
                // the row is shown on the next paint; focus its first control then
                requestAnimationFrame(() => row.current?.querySelector<HTMLElement>("input, select")?.focus());
              }}
            >
              <Plus aria-hidden="true" />
              {label}
            </Button>
          </td>
        </tr>
      )}
    </>
  );
}
