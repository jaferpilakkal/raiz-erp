"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { matchAction, paidBackAction } from "@/lib/actions/collection";
import { matchesStudent } from "@/lib/applications/find";
import { formatGrade, formatMoney } from "@/lib/format";

export type Owing = { enrolmentId: string; name: string; admissionNo: string | null; grade: string; owes: number };

/** How many of the students found are listed: enough to pick from, the rest by typing more. */
const SHOWN = 8;

/** P12's window: give the payment to a student, or say it was paid back in Nomod. */
export function MatchDecision({
  paymentId,
  students,
  canPayBack,
  closeHref,
}: {
  paymentId: string;
  /** Null: this user may not give it to a student (or it is not whole dirhams). */
  students: Owing[] | null;
  canPayBack: boolean;
  closeHref: string;
}) {
  const [how, setHow] = useState(students ? "student" : "back");
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState("");
  const found = (students ?? []).filter((s) => matchesStudent(q, s));
  // the chosen one stays listed while the search changes
  const shown = [...new Set([...(students ?? []).filter((s) => s.enrolmentId === chosen), ...found.slice(0, SHOWN)])];
  const cancel = (
    <Link href={closeHref} scroll={false} className={buttonVariants({ variant: "secondary" })}>
      Cancel
    </Link>
  );

  return (
    <div className="grid gap-4">
      {students && canPayBack && (
        <SegmentedControl
          name="how"
          legend="What to do with it"
          options={[
            { value: "student", label: "For a student" },
            { value: "back", label: "Pay it back" },
          ]}
          value={how}
          onChange={setHow}
        />
      )}
      {how === "student" && students ? (
        <ActionForm
          action={matchAction.bind(null, paymentId)}
          submit="Save"
          primary
          keeps
          after={cancel}
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <div className="grid w-full gap-2">
            <Field label="Student" htmlFor="match-find" required>
              <Input
                id="match-find"
                type="search"
                autoComplete="off"
                placeholder="Name or admission no."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </Field>
            <fieldset className="grid gap-1" data-testid="match-students">
              <legend className="sr-only">Choose the student</legend>
              {shown.map((s) => (
                <Radio
                  key={s.enrolmentId}
                  name="enrolmentId"
                  value={s.enrolmentId}
                  checked={chosen === s.enrolmentId}
                  onChange={() => setChosen(s.enrolmentId)}
                  required
                  label={`${s.name}, ${s.admissionNo ?? formatGrade(s.grade)}, owes ${formatMoney(s.owes)}`}
                />
              ))}
            </fieldset>
            {!shown.length && <EmptyState>No student who owes something matches.</EmptyState>}
            {found.length > SHOWN && <p className="text-muted-foreground">Type more to narrow the list.</p>}
            <p className="text-muted-foreground">The receipt is made and emailed, as for every payment.</p>
          </div>
        </ActionForm>
      ) : canPayBack ? (
        <ActionForm action={paidBackAction.bind(null, paymentId)} submit="Save" primary after={cancel}>
          <p className="w-full">Save once the money has been paid back in Nomod.</p>
        </ActionForm>
      ) : (
        <div className="grid justify-items-start gap-3 text-sm">
          <p>Only somebody who may refund can pay it back, in Nomod, and mark it here.</p>
          {cancel}
        </div>
      )}
    </div>
  );
}
