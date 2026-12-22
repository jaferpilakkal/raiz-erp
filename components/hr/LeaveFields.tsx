"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { daysText, leaveDays, type Holiday } from "@/lib/hr/days";
import { UNPAID_FROM } from "@/lib/hr/labels";

/** Add leave (H6): who, whole days or half a day, and how many working days that comes to as the dates are chosen. */
export function LeaveFields({
  people,
  holidays,
  today,
}: {
  people: { id: string; name: string; teaches: boolean }[];
  holidays: Holiday[];
  today: string;
}) {
  const [who, setWho] = useState("");
  const [half, setHalf] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const last = half ? from : to;
  const days = from && last >= from && Date.parse(last) - Date.parse(from) < 366 * 86_400_000 ? leaveDays({ from, to: last, half }, holidays) : null; // prettier-ignore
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
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="sr-only">Whole days or half a day</legend>
        <Radio label="Whole days" name="length" value="days" checked={!half} onChange={() => setHalf(false)} />
        <Radio label="Half a day" name="length" value="half" checked={half} onChange={() => setHalf(true)} />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={half ? "Date" : "From"} required>
          <DateField
            name="from"
            value={from}
            onChange={(e) => {
              const day = e.target.value;
              setFrom(day);
              if (to < day) setTo(day);
            }}
            required
          />
        </Field>
        {!half && (
          <Field label="To" required>
            <DateField name="to" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
          </Field>
        )}
      </div>
      <p aria-live="polite" className="text-sm">
        {days !== null && `Counts ${daysText(days)} working ${days === 0.5 || days === 1 ? "day" : "days"}. `}
        <span className="text-muted-foreground">Weekends and holidays are never leave.</span>
      </p>
      {!half && people.find((p) => p.id === who)?.teaches && (
        <div className="grid gap-1">
          <Checkbox name="long" label="Long leave" />
          <p className="pl-6 text-sm text-muted-foreground">
            The coordinator names an acting class teacher. The teacher returns by themselves on the end date.
          </p>
        </div>
      )}
    </>
  );
}

/** How a leave is paid (H6): each choice asks for its own proof. */
export function VerifyFields({
  decision,
  unpaidFrom,
  reason,
}: {
  decision: string | null;
  unpaidFrom: string | null;
  reason: string | null;
}) {
  const [chosen, setChosen] = useState(decision ?? "");
  const choice = (value: string, label: string) =>
    <Radio label={label} name="decision" value={value} checked={chosen === value} onChange={() => setChosen(value)} required />; // prettier-ignore
  return (
    <fieldset className="grid gap-3">
      <legend className="sr-only">How is this leave paid?</legend>
      {choice("paid_medical", "Paid, medical")}
      {chosen === "paid_medical" && (
        <Checkbox
          className="ml-6"
          name="certificate"
          label="Valid medical certificate received, copy kept on paper"
          defaultChecked={decision === "paid_medical"}
          required
        />
      )}
      {choice("paid_special", "Paid, special reason")}
      {chosen === "paid_special" && (
        <Field label="Reason" required className="ml-6">
          <Input name="reason" defaultValue={reason ?? ""} maxLength={300} required />
        </Field>
      )}
      {choice("unpaid", "Unpaid")}
      {chosen === "unpaid" && (
        <fieldset className="ml-6 flex flex-wrap gap-x-6">
          <legend className="mb-1 text-sm text-muted-foreground">Deducted from</legend>
          {Object.entries(UNPAID_FROM).map(([value, label]) => (
            <Radio
              key={value}
              label={label}
              name="unpaidFrom"
              value={value}
              defaultChecked={unpaidFrom === value}
              required
            />
          ))}
        </fieldset>
      )}
      {decision && choice("none", "Take the decision back: to verify again")}
    </fieldset>
  );
}
