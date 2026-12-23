"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { matchAction, matchAskedAction, paidBackAction } from "@/lib/actions/collection";
import { matchesStudent } from "@/lib/applications/find";
import { formatGrade, formatMoney } from "@/lib/format";

export type Owing = { enrolmentId: string; name: string; admissionNo: string | null; grade: string; owes: number };

/** How many of the students found are listed: enough to pick from, the rest by typing more. */
const SHOWN = 8;

/** P12's window: give the payment to a student, or say it was paid back in Nomod. */
export function MatchDecision({
  paymentId,
  students,
  asked,
  canPayBack,
  closeHref,
}: {
  paymentId: string;
  /** Null: this user may not give it to a student (or it is not whole dirhams). */
  students: Owing[] | null;
  /** The children and amounts it was asked for, when it can be placed as asked. */
  asked: { name: string; amount: number; gradeName: string }[] | null;
  canPayBack: boolean;
  closeHref: string;
}) {
  const choices = [
    ...(asked ? [{ value: "asked", label: "For the children it was paid for" }] : []),
    ...(students ? [{ value: "student", label: "For a student" }] : []),
    ...(canPayBack ? [{ value: "back", label: "Pay it back" }] : []),
  ];
  const [how, setHow] = useState(choices[0]?.value);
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
      {choices.length > 1 && (
        <fieldset className="grid gap-1">
          <legend className="sr-only">What to do with it</legend>
          {choices.map((c) => (
            <Radio
              key={c.value}
              name="how"
              value={c.value}
              label={c.label}
              checked={how === c.value}
              onChange={() => setHow(c.value)}
            />
          ))}
        </fieldset>
      )}
      {how === "asked" && asked ? (
        <ActionForm action={matchAskedAction.bind(null, paymentId)} submit="Save" primary after={cancel}>
          <ul className="grid w-full divide-y divide-border border-y border-border" data-testid="match-asked">
            {asked.map((a, i) => (
              <li key={i} className="flex justify-between gap-4 py-2">
                {/* a child with two years says which each is */}
                <span>
                  {a.name}
                  {asked.filter((x) => x.name === a.name).length > 1 && `, ${formatGrade(a.gradeName)}`}
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(a.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="w-full text-muted-foreground">A receipt is made and emailed for each.</p>
        </ActionForm>
      ) : how === "student" && students ? (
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
