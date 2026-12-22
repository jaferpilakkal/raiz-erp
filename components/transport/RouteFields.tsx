import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { RouteChoices, RouteRow } from "@/lib/db/transport/routes";

export const TRIP: Record<number, string> = { 1: "First", 2: "Second" };

/** A route's fields, in the Add route window and behind the switch (R7). */
export function RouteFields({ choices, route }: { choices: RouteChoices; route?: RouteRow }) {
  const has = new Set(route?.areas.map((a) => a.id));
  return (
    <>
      <Field label="Name" required>
        <Input name="name" defaultValue={route?.name} maxLength={60} required />
      </Field>
      <Field label="Bus" required>
        <Select name="busId" defaultValue={route?.busId ?? ""} required>
          <option value="">Choose…</option>
          {choices.buses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.number}, {b.plate}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="grid gap-1 text-sm">
        <legend className="mb-1 font-semibold">
          Areas
          <span aria-hidden="true" className="ml-1 text-destructive">
            *
          </span>
        </legend>
        <div className="flex flex-wrap gap-x-5">
          {choices.areas.map((a) => (
            <Checkbox key={a.id} label={a.name} name="areaIds" value={a.id} defaultChecked={has.has(a.id)} />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">An area can be on several routes.</p>
      </fieldset>
      <Field
        label="Trip"
        required
        hint="Second only when the bus drives twice. Routes on the same trip share its seats and its pick-up order."
      >
        <Select name="trip" defaultValue={route?.trip ?? 1}>
          <option value="1">{TRIP[1]}</option>
          <option value="2">{TRIP[2]}</option>
        </Select>
      </Field>
    </>
  );
}
