"use client";

import { useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { formatMonth } from "@/lib/format";
import { average } from "@/lib/hr/appraisal";
import { monthsFrom } from "@/lib/hr/days";

/** Start appraisal (H10): who, the months it is about, and who will fill it in, which is never chosen. */
export function StartFields({
  people,
  months,
}: {
  people: { id: string; name: string; filler: string }[];
  /** The months it can begin in; the newest, a year ago, is the usual one. */
  months: string[];
}) {
  const [who, setWho] = useState("");
  const [from, setFrom] = useState(months.at(-1)!);
  const year = monthsFrom(from, 12);
  return (
    <>
      <Field label="Who" required>
        <Select name="employmentId" value={who} onChange={(e) => setWho(e.target.value)} required>
          <option value="">Choose</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From" required>
          <Select name="from" value={from} onChange={(e) => setFrom(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatMonth(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="To" required>
          <Select key={from} name="to" defaultValue={year.at(-1)}>
            {year.map((m) => (
              <option key={m} value={m}>
                {formatMonth(m)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {who && (
        <p aria-live="polite" className="text-sm">
          {people.find((p) => p.id === who)?.filler}
        </p>
      )}
    </>
  );
}

/** Fill in (H10): a mark for each point, the average as it is typed, and the two texts. */
export function MarkFields({
  points,
  before,
  wentWell,
  improve,
}: {
  points: { id: string; name: string }[];
  /** What was marked before it was sent back, by the point's name. */
  before: Record<string, number>;
  wentWell: string | null;
  improve: string | null;
}) {
  const [marks, setMarks] = useState<Record<string, number>>(() =>
    Object.fromEntries(points.flatMap((p) => (before[p.name] ? [[p.id, before[p.name]]] : []))),
  );
  const given = points.flatMap((p) => marks[p.id] ?? []);
  return (
    <>
      <p className="text-sm text-muted-foreground">1 is weak, 5 is very good.</p>
      <div className="grid gap-3">
        {points.map((p) => (
          <fieldset key={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <legend className="text-sm font-semibold">{p.name}</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <Radio
                key={n}
                label={n}
                name={`marks.${p.id}`}
                value={n}
                checked={marks[p.id] === n}
                onChange={() => setMarks({ ...marks, [p.id]: n })}
                required
              />
            ))}
          </fieldset>
        ))}
      </div>
      <p aria-live="polite" className="text-sm font-semibold">
        {given.length === points.length &&
          given.length > 0 &&
          `Average ${average(given.map((mark) => ({ point: "", mark })))} of 5`}
      </p>
      <Field label="What went well" required>
        <Textarea name="wentWell" defaultValue={wentWell ?? ""} maxLength={2000} rows={4} required />
      </Field>
      <Field label="What to improve" required>
        <Textarea name="improve" defaultValue={improve ?? ""} maxLength={2000} rows={4} required />
      </Field>
    </>
  );
}

/** "Add a raise" on Finish: the new salary is asked, and sent, only once this is ticked. */
export function Raise({ now, children }: { now: ReactNode; children: ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <Checkbox
        name="raise"
        label={<>Add a raise (now {now})</>}
        checked={on}
        onChange={(e) => setOn(e.target.checked)}
      />
      {on && (
        <>
          {children}
          <p className="text-sm text-muted-foreground">
            The raise goes to the salary on the profile. The appraisal&apos;s PDF does not show it.
          </p>
        </>
      )}
    </>
  );
}
