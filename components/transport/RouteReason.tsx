"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";

/**
 * Behind a route's switch (R7): a bus and trip that its students would overfill asks for a reason. `full` holds those,
 * as "<bus id>:<trip>"; the choice is read from the form around this.
 */
export function RouteReason({ full }: { full: string[] }) {
  const mark = useRef<HTMLDivElement>(null);
  const [asks, setAsks] = useState(false);
  useEffect(() => {
    const form = mark.current!.closest("form")!;
    const read = () => {
      const data = new FormData(form);
      setAsks(full.includes(`${data.get("busId")}:${data.get("trip")}`));
    };
    form.addEventListener("change", read);
    return () => form.removeEventListener("change", read);
  }, [full]);
  return (
    <div ref={mark} className="grid gap-4 empty:hidden">
      {asks && (
        <>
          <Alert tone="warning">
            That trip would be over its seats. The route’s students move with it; give a reason to go on.
          </Alert>
          <Field label="Reason" required>
            <Textarea name="reason" rows={2} maxLength={500} required />
          </Field>
        </>
      )}
    </div>
  );
}
