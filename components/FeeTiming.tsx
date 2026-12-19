"use client";

import { Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Hint } from "@/components/ui/help";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { billedMonths, bitsOf, EVERY_MONTH, monthName, type FeeYear } from "@/lib/fees/terms";
import { formatGrade } from "@/lib/format";

/**
 * The months a monthly fee is charged in (owner, 7 Dec 2026, ADR-038): a tick for each month `year` bills. With `name`
 * the mask goes with the form in one hidden box; controlled with `mask`, else it keeps its own from `defaultMask`.
 */
export function MonthTicks({
  year,
  name,
  mask,
  defaultMask = EVERY_MONTH,
  onChange,
  label = "Months",
}: {
  year: FeeYear;
  name?: string;
  mask?: number;
  defaultMask?: number;
  onChange?: (mask: number) => void;
  label?: ReactNode;
}) {
  const [own, setOwn] = useState(defaultMask);
  const billed = billedMonths(year.termMonths);
  const value = (mask ?? own) & billed;
  const set = (m: number) => {
    setOwn(m);
    onChange?.(m);
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {bitsOf(billed).map((b) => (
          <Checkbox
            key={b}
            label={monthName(b, year.startDate, true)}
            checked={!!(value & (1 << b))}
            onChange={() => set(value ^ (1 << b))}
          />
        ))}
      </div>
      {name && <input type="hidden" name={name} value={value} />}
    </fieldset>
  );
}

/** The term a one-time fee falls in (ADR-038). */
export function TermField({
  name,
  value,
  defaultValue = 1,
  onChange,
  label = "Term",
}: {
  name?: string;
  value?: number;
  defaultValue?: number;
  onChange?: (term: 1 | 2 | 3) => void;
  label?: ReactNode;
}) {
  return (
    <Field label={label}>
      <Select
        name={name}
        {...(value === undefined ? { defaultValue } : { value })}
        onChange={(e) => onChange?.(Number(e.target.value) as 1 | 2 | 3)}
      >
        <option value={1}>Term 1</option>
        <option value={2}>Term 2</option>
        <option value={3}>Term 3</option>
      </Select>
    </Field>
  );
}

/**
 * "+ New fee type" of screen 11 (owner, 7 Dec 2026, ADR-038): its name, how it is charged with its months or term, who
 * pays it, the grades it applies to and one amount for them. Hidden, not unmounted: closed, its blank name adds nothing.
 */
export function NewFeeTypeFields({ year, grades }: { year: FeeYear; grades: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<"one_time" | "monthly">("one_time");
  const [scope, setScope] = useState<"all" | "chosen">("all");
  const panel = useId();
  return (
    <div className="grid gap-3 text-sm">
      <Button
        type="button"
        variant="link"
        className="w-fit font-semibold"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
      >
        <Plus aria-hidden="true" />
        New fee type
      </Button>
      <div id={panel} className={open ? "grid max-w-xl gap-4" : "hidden"}>
        <Field label="Name">
          <Input name="name" placeholder="e.g. Lab fee" maxLength={120} />
        </Field>
        <fieldset>
          <legend className="mb-1 font-semibold">Charged</legend>
          <Radio
            className="mr-5"
            label="One-time"
            name="chargeBasis"
            value="one_time"
            checked={basis === "one_time"}
            onChange={() => setBasis("one_time")}
          />
          <Radio
            className="mr-5"
            label="Monthly"
            name="chargeBasis"
            value="monthly"
            checked={basis === "monthly"}
            onChange={() => setBasis("monthly")}
          />
        </fieldset>
        {basis === "monthly" ? <MonthTicks year={year} name="months" /> : <TermField name="term" />}
        <fieldset aria-label="Applies to">
          <legend className="mb-1 flex items-center gap-2 font-semibold">
            Applies to
            <Hint label="who pays a fee type">
              A fee for selected students is added to a student&apos;s fees by the officer.
            </Hint>
          </legend>
          <Radio
            className="mr-5"
            label="All students in the grade"
            name="appliesTo"
            value="all_in_grade"
            defaultChecked
          />
          <Radio className="mr-5" label="Selected students only" name="appliesTo" value="selected" />
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">Grades</legend>
          <div>
            <Radio
              className="mr-5"
              label="All grades"
              name="gradeScope"
              value="all"
              checked={scope === "all"}
              onChange={() => setScope("all")}
            />
            <Radio
              className="mr-5"
              label="Chosen grades"
              name="gradeScope"
              value="chosen"
              checked={scope === "chosen"}
              onChange={() => setScope("chosen")}
            />
          </div>
          {scope === "chosen" && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {grades.map((g) => (
                <Checkbox key={g.id} label={formatGrade(g.name)} name={`grades.${g.id}`} />
              ))}
            </div>
          )}
        </fieldset>
        <Field label="Amount (AED)">
          <Input name="amount" inputMode="numeric" className="w-28 text-right" />
        </Field>
      </div>
    </div>
  );
}
