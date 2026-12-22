"use client";

import { useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";

type Line = { id: string; name: string; held: string[] };

/**
 * A staff member's roles, one line per institution with a tick per role (every role but Super Admin). A Super Admin
 * tick comes first, shown to Super Admins only: a Super Admin works in every institution, so the lines are replaced
 * by "All institutions" and stay in the form, hidden (the server ignores them for a Super Admin).
 * Field names: `superAdmin`, `grants.<institutionId>.<role>`.
 */
export function RoleInstitutions({
  roles,
  lines,
  superAdmin,
}: {
  roles: [value: string, label: string][];
  lines: Line[];
  /** Undefined: the tick is not shown (an institution admin). Otherwise whether it starts ticked. */
  superAdmin?: boolean;
}) {
  const [all, setAll] = useState(superAdmin ?? false);
  const box = useRef<HTMLDivElement>(null);
  // a refused or sent ActionForm resets its fields; the tick goes back to its default, so the lines follow
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const onReset = () => setAll(superAdmin ?? false);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [superAdmin]);
  return (
    <div ref={box} className="col-span-full flex flex-col gap-3 text-sm">
      {superAdmin !== undefined && (
        <Checkbox
          label="Super Admin"
          name="superAdmin"
          value="on"
          defaultChecked={superAdmin}
          onChange={(e) => setAll(e.target.checked)}
        />
      )}
      {all && <p>All institutions</p>}
      <div className={all ? "hidden" : "flex flex-col gap-3"}>
        {lines.map((line) => (
          <fieldset key={line.id} className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold">{line.name}</legend>
            <div className="flex flex-wrap gap-x-5">
              {roles.map(([value, label]) => (
                <Checkbox
                  key={value}
                  label={label}
                  name={`grants.${line.id}.${value}`}
                  value="on"
                  defaultChecked={line.held.includes(value)}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </div>
  );
}
