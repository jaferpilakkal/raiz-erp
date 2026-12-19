"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { formatMonth } from "@/lib/format";
import { MOST_MONTHS } from "@/lib/hr/labels";

type Who = { id: string; name: string };
const amount = { inputMode: "decimal", autoComplete: "off", className: "w-32 text-right tabular-nums" } as const;

function Person({ people }: { people: Who[] }) {
  return (
    <Field label="Who" required>
      <Select name="employmentId" defaultValue={people.length === 1 ? people[0].id : ""} required>
        <option value="">Choose</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
const Amount = () => (
  <Field label="Amount (AED)" required>
    <Input name="amount" required {...amount} />
  </Field>
);
const Reason = ({ label = "Reason" }: { label?: string }) => (
  <Field label={label} required>
    <Input name="what" maxLength={160} required />
  </Field>
);

/** Add bonus (H7): one amount for everyone ticked; each can be changed. */
export function BonusFields({ people }: { people: Who[] }) {
  const [each, setEach] = useState("");
  const [ticked, setTicked] = useState<Record<string, boolean>>(people.length === 1 ? { [people[0].id]: true } : {});
  const [own, setOwn] = useState<Record<string, string>>({});
  return (
    <>
      <Field label="Amount for each (AED)" hint="Each person's can be changed below">
        <Input value={each} onChange={(e) => setEach(e.target.value)} {...amount} />
      </Field>
      <Reason label="What for" />
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Who gets it</legend>
        <ul className="max-h-72 overflow-y-auto">
          {people.map((p) => (
            <li key={p.id} className="flex min-h-10 items-center justify-between gap-4">
              <Checkbox
                name={`who.${p.id}.ok`}
                label={p.name}
                checked={!!ticked[p.id]}
                onChange={(e) => setTicked({ ...ticked, [p.id]: e.target.checked })}
              />
              {ticked[p.id] && (
                <Input
                  name={`who.${p.id}.amount`}
                  aria-label={`Amount for ${p.name}`}
                  value={own[p.id] ?? each}
                  onChange={(e) => setOwn({ ...own, [p.id]: e.target.value })}
                  required
                  {...amount}
                />
              )}
            </li>
          ))}
        </ul>
      </fieldset>
    </>
  );
}

export const DeductionFields = ({ people }: { people: Who[] }) => (
  <>
    <Person people={people} />
    <Amount />
    <Reason />
  </>
);

export const ArrearFields = ({ people }: { people: Who[] }) => (
  <>
    <Person people={people} />
    <fieldset className="flex flex-wrap gap-x-6">
      <legend className="sr-only">Plus or minus</legend>
      <Radio label="Plus" name="sign" value="plus" defaultChecked />
      <Radio label="Minus" name="sign" value="minus" />
    </fieldset>
    <Amount />
    <Reason />
    <p className="text-sm text-muted-foreground">
      Only for a bonus, deduction or advance of a finalized month. An arrear from leave is made by itself.
    </p>
  </>
);

/** Add advance (H7, H9). `months`: the first month it can be taken back in, and the ones after. */
export const AdvanceFields = ({ people, months }: { people: Who[]; months: string[] }) => (
  <>
    <Person people={people} />
    <Amount />
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Take back over" required>
        <Select name="months" defaultValue="1">
          {Array.from({ length: MOST_MONTHS }, (_, i) => (
            <option key={i} value={i + 1}>
              {i ? `${i + 1} months` : "1 month"}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="First month" required>
        <Select name="first" defaultValue={months[0]}>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </Select>
      </Field>
    </div>
    <p className="text-sm text-muted-foreground">It goes to the accountant, who pays it out.</p>
  </>
);
