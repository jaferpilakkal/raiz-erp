"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { LEAVING_REASON } from "@/lib/hr/labels";

/** Remove a staff member (H5): the last working day, the reason, and what Raiz does then, which a move changes. */
export function LeavingFields({
  other,
  mayKeep,
}: {
  /** The other institution, for a move; none while Raiz has one, or more than two. */
  other?: { id: string; name: string };
  /** Whoever gives the roles here may leave them on after a move. */
  mayKeep: boolean;
}) {
  const [reason, setReason] = useState("");
  const moves = reason === "moved" && other;
  return (
    <>
      <Field label="Last working day" required>
        <DateField name="lastDay" required />
      </Field>
      <Field label="Reason" required>
        <Select name="reason" value={reason} onChange={(e) => setReason(e.target.value)} required>
          <option value="">Choose</option>
          {Object.entries(LEAVING_REASON)
            .filter(([value]) => value !== "moved" || other)
            .map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
        </Select>
      </Field>
      <div className="grid gap-2 text-sm" aria-live="polite">
        {moves ? (
          <>
            <input type="hidden" name="to" value={other.id} />
            <p className="font-semibold">This employment ends after that day, and Raiz</p>
            <ul className="grid list-disc gap-1 pl-5">
              <li>
                starts one at {other.name} from the next day, for the same person. Its HR completes the job and salary;
              </li>
              <li>
                keeps the login. This institution&apos;s roles are taken off, and with Teacher the teachers list and any
                class place here, unless its admin keeps them;
              </li>
              <li>works out the last salary here on its own, as for anyone leaving.</li>
            </ul>
            {mayKeep && (
              <label className="flex min-h-8 items-center gap-2">
                <Checkbox name="keepsRoles" />
                Keep the roles here
              </label>
            )}
            <p className="text-muted-foreground">
              This employment&apos;s salary, leave, advances, appraisals, warnings and slips stay here. Only the person
              goes on. Until the last working day the move can be taken back.
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">After that day, Raiz</p>
            <ul className="grid list-disc gap-1 pl-5">
              <li>
                ends their employment here, moves them to Inactive, and ends their roles in both institutions and their
                login, if they have one;
              </li>
              <li>takes a teacher off both teachers lists and any class-teacher place;</li>
              <li>takes them out of the month&apos;s draft: their last salary is worked out on its own.</li>
            </ul>
            <p className="text-muted-foreground">
              Stays for good: the person, and this employment with its documents, leave and salary slips. Until the last
              working day the leaving can be taken back.
            </p>
          </>
        )}
      </div>
    </>
  );
}
