"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { TeacherCandidate } from "@/lib/db/teachers/list";

/** "Add teacher" (T2): the person, and an email only for one without a login (gap 14). */
export function AddTeacherFields({ people, others }: { people: TeacherCandidate[]; others: string[] }) {
  const [chosen, setChosen] = useState("");
  const invited = people.find((p) => p.id === chosen)?.hasLogin === false;
  return (
    <>
      <Field
        label="Staff member"
        required
        hint={`Any active person on the staff list${others.length ? `, also one employed by ${others.join(" or ")}` : ""}.`}
      >
        <Select name="staffId" required value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="" disabled>
            Choose a staff member
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.name, p.jobTitle, p.employer].filter(Boolean).join(", ")}
            </option>
          ))}
        </Select>
      </Field>
      {invited && (
        <Field label="Email" required hint="They have no login yet, so Raiz sends an invitation.">
          <Input key={chosen} type="email" name="email" required autoComplete="off" />
        </Field>
      )}
    </>
  );
}
