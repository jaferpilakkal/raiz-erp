"use client";

import { useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";

type Box = { id: string; label: string; name: string; value: string; defaultChecked: boolean };

/**
 * A staff member's role and the institutions they work in. A super admin works in all of them, so for that role the
 * boxes are replaced by "All institutions". The boxes stay in the form, hidden, so the form posts exactly what it
 * did before (the server ignores them for a super admin).
 */
export function RoleInstitutions({
  roles,
  defaultRole,
  boxes,
}: {
  roles: [value: string, label: string][];
  /** "" opens the select on "Choose…" (the invite). */
  defaultRole: string;
  boxes: Box[];
}) {
  const [role, setRole] = useState(defaultRole);
  const all = role === "super_admin";
  const box = useRef<HTMLFieldSetElement>(null);
  // a refused or sent ActionForm resets its fields; the role select goes back to its default, so the boxes follow
  useEffect(() => {
    const form = box.current?.form;
    if (!form) return;
    const onReset = () => setRole(defaultRole);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultRole]);
  return (
    <>
      <Field label="Role">
        <Select name="role" required defaultValue={defaultRole} onChange={(e) => setRole(e.target.value)}>
          {/* no role chosen for you: a careless Send should not give full access (Q20 A, the owner, 3 Dec 2026) */}
          {defaultRole === "" && <option value="">Choose…</option>}
          {roles.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset ref={box} className="col-span-full flex flex-col gap-1 text-sm">
        <legend className="mb-1 font-medium">Institutions</legend>
        {all && <p>All institutions</p>}
        <div className={all ? "hidden" : "flex flex-wrap gap-x-5"}>
          {boxes.map((b) => (
            <Checkbox key={b.id} label={b.label} name={b.name} value={b.value} defaultChecked={b.defaultChecked} />
          ))}
        </div>
      </fieldset>
    </>
  );
}
