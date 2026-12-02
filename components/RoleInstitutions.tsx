"use client";

import { useState } from "react";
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
  defaultRole: string;
  boxes: Box[];
}) {
  const [role, setRole] = useState(defaultRole);
  const all = role === "super_admin";
  return (
    <>
      <Field label="Role">
        <Select name="role" defaultValue={defaultRole} onChange={(e) => setRole(e.target.value)}>
          {roles.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="col-span-full flex flex-col gap-1 text-sm">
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
