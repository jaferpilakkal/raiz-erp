"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { routeText } from "@/components/transport/route-text";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { addToTransportAction, changeAreaAction, stopTransportAction } from "@/lib/actions/transport-changes";
import type { AreaChoice } from "@/lib/db/transport/changes";
import type { RouteChoice } from "@/lib/db/transport/places";
import { billedMonths, bitsOf, monthName, type FeeYear } from "@/lib/fees/terms";
import { formatMoney, MONTH_NAMES } from "@/lib/format";
import { transportChange, type BusChange, type BusLine } from "@/lib/transport/change";

type Fees = { year: FeeYear; lines: BusLine[] };
/** A month a window offers: its place in the plan's year, "November 2027" and the day a change in it begins. */
export type OpenMonth = { bit: number; label: string; day: string };

/** "November to March, May": runs of billed months in full. */
function monthWords(mask: number, year: FeeYear) {
  const runs: number[][] = [];
  let open = false;
  for (const b of bitsOf(billedMonths(year.termMonths))) {
    const ticked = !!(mask & (1 << b));
    if (ticked && open) runs.at(-1)!.push(b);
    else if (ticked) runs.push([b]);
    open = ticked;
  }
  const name = (b: number) => monthName(b, year.startDate);
  return runs.map((r) => (r.length > 1 ? `${name(r[0]!)} to ${name(r.at(-1)!)}` : name(r[0]!))).join(", ");
}

const billed = (lines: BusLine[], bit: number) => {
  const l = lines.find((x) => !x.isRemoved && x.monthMask & (1 << bit));
  return l ? (l.monthAmounts?.[bit] ?? l.amount) : null;
};

/** What the change does to the fees: the figure the save is held to, and the words for it. */
function effect({ year, lines }: Fees, change: BusChange | null) {
  if (!change) return { difference: 0, moved: 0, detail: "" };
  const { lines: after, moved, difference } = transportChange(year, lines, change);
  const months = bitsOf(moved);
  const words = (bits: number[]) =>
    monthWords(
      bits.reduce((m, b) => m | (1 << b), 0),
      year,
    );
  const count = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;
  const same = (all: number[]) => (all.every((v) => v === all[0]) ? all[0] : undefined);
  let detail = "";
  if (change.kind === "months") {
    const off = months.filter((b) => billed(after, b) === null);
    const on = months.filter((b) => billed(after, b) !== null);
    const is = (n: number) => (n === 1 ? "is" : "are");
    detail = [
      off.length && `${words(off)} ${is(off.length)} not billed.`,
      on.length && `${words(on)} ${is(on.length)} billed again.`,
    ]
      .filter(Boolean)
      .join(" ");
  } else if (months.length) {
    const head = `${words(months)}, ${count(months.length)}`;
    const each =
      change.kind === "area" ? same(months.map((b) => (billed(after, b) ?? 0) - (billed(lines, b) ?? 0))) : 0;
    const price = change.kind === "add" ? same(months.map((b) => billed(after, b) ?? 0)) : undefined;
    detail = each
      ? `${head}, ${formatMoney(Math.abs(each))} ${each > 0 ? "more" : "less"} each.`
      : price
        ? `${head} at ${formatMoney(price)}.`
        : `${head}.`;
  }
  return { difference, moved, detail };
}

function FeeLine({ difference, detail }: { difference: number; detail: string }) {
  return (
    <div role="status">
      <Alert tone="info" testId="fee-effect">
        <strong className="block">
          {difference
            ? `Transport fees: ${difference > 0 ? "+" : ""}${formatMoney(difference)}`
            : "The fees do not change."}
        </strong>
        {detail}
      </Alert>
    </div>
  );
}

const Full = ({ bus }: { bus: string }) => <Alert tone="warning">{bus} is full. Give a reason to go on.</Alert>;

const Reason = ({ required }: { required: boolean }) => (
  <Field label="Reason" required={required}>
    <Textarea name="reason" rows={2} maxLength={500} required={required} />
  </Field>
);

const seats = (r: RouteChoice) => `${routeText(r)}, ${r.taken} of ${r.seats} seats`;

/** An area the plan billed before is billed at its old price again. */
const priceText = (a: AreaChoice, lines: BusLine[]) =>
  `${a.name}, ${formatMoney(lines.find((l) => l.areaId === a.id)?.amount ?? a.monthly!)} a month`;

const Point = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Field label="Pick-up and drop point" required>
    <Input name="pickupPoint" value={value} onChange={(e) => onChange(e.target.value)} maxLength={300} required />
  </Field>
);

/** A place the child has, as the window weighs a new route against it. */
export type Riding = { routeId: string; busId: string; trip: number; routeName: string; lastDay: string };

export function ChangeAreaForm({
  enrolmentId,
  seen,
  closeHref,
  firstName,
  fees,
  areas,
  areaId: now,
  pickupPoint,
  months,
  places,
}: {
  enrolmentId: string;
  /** `childStamp` of the child as the window was opened. */
  seen: string;
  closeHref: string;
  firstName: string;
  fees: Fees;
  areas: AreaChoice[];
  areaId: string | null;
  pickupPoint: string | null;
  months: OpenMonth[];
  places: Riding[];
}) {
  const [areaId, setAreaId] = useState("");
  const [point, setPoint] = useState("");
  const [from, setFrom] = useState(months[0]!.bit);
  // null: not chosen by hand, so the present route where it covers the area
  const [picked, setPicked] = useState<string | null>(null);
  const to = areas.find((a) => a.id === areaId);
  const day = months.find((m) => m.bit === from)!.day;
  const was = places.find((p) => p.lastDay >= day);
  const covers = !!was && !!to?.routes.some((r) => r.id === was.routeId);
  const routeId = picked ?? (covers ? was.routeId : "");
  const route = to?.routes.find((r) => r.id === routeId);
  const full = !!route && !(was?.busId === route.busId && was.trip === route.trip) && route.taken >= route.seats;
  // the present area too: it may begin only later, on a change saved before
  const change: BusChange | null = to ? { kind: "area", areaId: to.id, monthly: to.monthly ?? 0, from } : null;
  const fee = effect(fees, change);
  return (
    <DialogForm action={changeAreaAction.bind(null, enrolmentId)} submit="Save change" closeHref={closeHref}>
      <input type="hidden" name="shown" value={fee.difference} />
      <input type="hidden" name="seen" value={seen} />
      <Field label="New area" required>
        <Select
          name="areaId"
          value={areaId}
          onChange={(e) => {
            setAreaId(e.target.value);
            setPoint(e.target.value === now ? (pickupPoint ?? "") : "");
            setPicked(null);
          }}
          required
        >
          <option value="">Choose…</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.id === now ? `${a.name}, as now` : priceText(a, fees.lines)}
            </option>
          ))}
        </Select>
      </Field>
      <Point value={point} onChange={setPoint} />
      <Field label="From" required>
        <Select name="from" value={from} onChange={(e) => setFrom(Number(e.target.value))} required>
          {months.map((m) => (
            <option key={m.bit} value={m.bit}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      {to && (
        <Field
          label="New route"
          hint={
            was && !covers
              ? `${firstName}'s ${was.routeName} route does not cover ${to.name}.`
              : `Only routes that cover ${to.name} are listed.`
          }
        >
          <Select name="routeId" value={routeId} onChange={(e) => setPicked(e.target.value)}>
            {/* while the present route covers the area, the save keeps it: there is no "later" to choose */}
            {!covers && <option value="">To be assigned later</option>}
            {to.routes.map((r) => (
              <option key={r.id} value={r.id}>
                {seats(r)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {to && <FeeLine {...fee} />}
      {full && <Full bus={route.busNumber} />}
      <Reason required={fee.moved !== 0 || full} />
      <p className="text-xs text-muted-foreground">
        A new OT card is made. Before the family’s first payment, a new admission letter too. If {firstName} has
        re-registered, next year changes with it.
      </p>
    </DialogForm>
  );
}

export function StopForm({
  enrolmentId,
  seen,
  closeHref,
  firstName,
  busNumber,
  fees,
  months,
  never,
}: {
  enrolmentId: string;
  /** `childStamp` of the child as the window was opened. */
  seen: string;
  closeHref: string;
  firstName: string;
  busNumber: string | null;
  fees: Fees;
  /** `day` is the month's last day. */
  months: OpenMonth[];
  never: boolean;
}) {
  const [last, setLast] = useState("");
  const month = months.find((m) => String(m.bit) === last);
  const change: BusChange | null = last ? { kind: "stop", last: month ? month.bit : null } : null;
  const fee = effect(fees, change);
  const after = month && `${Number(month.day.slice(8))} ${MONTH_NAMES[Number(month.day.slice(5, 7)) - 1]}`;
  return (
    <DialogForm action={stopTransportAction.bind(null, enrolmentId)} submit="Stop transport" closeHref={closeHref}>
      <input type="hidden" name="shown" value={fee.difference} />
      <input type="hidden" name="seen" value={seen} />
      <Field label="Last month" required>
        <Select name="last" value={last} onChange={(e) => setLast(e.target.value)} required>
          <option value="">Choose…</option>
          {never && <option value="never">None, never rode</option>}
          {months.map((m) => (
            <option key={m.bit} value={m.bit}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      {change && <FeeLine {...fee} />}
      <Reason required />
      <p className="text-xs text-muted-foreground">
        {after
          ? `${firstName} ${busNumber ? `leaves ${busNumber}` : "stops using transport"} after ${after}. `
          : last === "never"
            ? `${firstName} never rode, so no month is billed. `
            : ""}
        If the family has already paid for those months, it shows as overpaid in Fee accounts and the fee officer
        carries or refunds it. If {firstName} has re-registered, next year’s transport stops too.
      </p>
    </DialogForm>
  );
}

/** A billed month as a chip: `fixed` ones are read only. */
export type MonthChip = { bit: number; name: string; fixed: boolean };

function Months({ all, ticks, onToggle }: { all: MonthChip[]; ticks: number; onToggle: (bit: number) => void }) {
  return (
    <ul className="flex flex-wrap gap-2 text-xs">
      {all.map((m) => {
        const on = (ticks & (1 << m.bit)) !== 0;
        const look = `block min-w-11 rounded-md border px-2 py-1 text-center ${
          !on
            ? "border-border text-subtle-foreground line-through"
            : m.fixed
              ? "border-dashed border-primary text-primary"
              : "border-primary bg-primary text-primary-foreground"
        }`;
        return (
          <li key={m.bit}>
            {m.fixed ? (
              <span className={look}>
                {m.name}
                <span className="sr-only">{on ? ", billed" : ", not billed"}, cannot be changed</span>
              </span>
            ) : (
              <label
                className={`relative ${look} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring`}
              >
                <input
                  type="checkbox"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  checked={on}
                  onChange={() => onToggle(m.bit)}
                />
                {m.name}
              </label>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const open = (all: MonthChip[]) => all.reduce((mask, m) => (m.fixed ? mask : mask | (1 << m.bit)), 0);

/** Months behind the switch (R3): the coming ones off or back on. */
export function SkipFields({
  seen,
  fees,
  areaId,
  monthly,
  home,
  ticks: was,
  months,
}: {
  seen: string;
  fees: Fees;
  areaId: string;
  monthly: number;
  /** The area each month is ridden from (`homes`). */
  home: Record<number, string>;
  ticks: number;
  months: MonthChip[];
}) {
  const coming = open(months);
  const [ticks, setTicks] = useState(was);
  const from = bitsOf(coming)[0]!;
  const fee = effect(fees, { kind: "months", areaId, monthly, home, from, ticks: (ticks & coming) | (was & ~coming) });
  return (
    <>
      <input type="hidden" name="months" value={ticks & coming} />
      <input type="hidden" name="shown" value={fee.difference} />
      <input type="hidden" name="seen" value={seen} />
      <Months all={months} ticks={ticks} onToggle={(b) => setTicks((t) => t ^ (1 << b))} />
      <FeeLine {...fee} />
      <Reason required />
      <p className="text-xs text-muted-foreground">Only coming months can be skipped. The seat on the bus is kept.</p>
    </>
  );
}

/** R4's form for the chosen child. */
export function AddForm({
  enrolmentId,
  seen,
  doneHref,
  fees,
  areas,
  areaId: known,
  pickupPoint,
  months,
}: {
  enrolmentId: string;
  /** `childStamp` of the child as the window was opened. */
  seen: string;
  doneHref: string;
  fees: Fees;
  areas: AreaChoice[];
  areaId: string | null;
  pickupPoint: string | null;
  months: MonthChip[];
}) {
  const router = useRouter();
  const [areaId, setAreaId] = useState(areas.some((a) => a.id === known) ? known! : "");
  const [point, setPoint] = useState(pickupPoint ?? "");
  const [routeId, setRouteId] = useState("");
  const [ticks, setTicks] = useState(() => open(months));
  const to = areas.find((a) => a.id === areaId);
  const route = to?.routes.find((r) => r.id === routeId);
  const full = !!route && route.taken >= route.seats;
  const fee = effect(
    fees,
    to ? { kind: "add", areaId: to.id, monthly: to.monthly!, ticks: ticks & open(months) } : null,
  );
  return (
    <ActionForm
      submit="Add to transport"
      primary
      keeps
      className="grid gap-x-8 gap-y-4 text-sm lg:grid-cols-2 [&>button]:justify-self-start"
      action={async (prev, form) => {
        const r = await addToTransportAction(enrolmentId, prev, form);
        if (r.ok) router.push(doneHref);
        return r;
      }}
    >
      <div className="grid min-w-0 content-start gap-4">
        <input type="hidden" name="months" value={ticks & open(months)} />
        <input type="hidden" name="shown" value={fee.difference} />
        <input type="hidden" name="seen" value={seen} />
        <Field label="Area" required hint="An area without a price cannot be chosen until Masters has one.">
          <Select
            name="areaId"
            value={areaId}
            onChange={(e) => {
              setAreaId(e.target.value);
              setRouteId("");
            }}
            required
          >
            <option value="">Choose…</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {priceText(a, fees.lines)}
              </option>
            ))}
          </Select>
        </Field>
        <Point value={point} onChange={setPoint} />
        <Field label="Route" hint="Can be left for later. The student then shows as “Not assigned”.">
          <Select name="routeId" value={routeId} onChange={(e) => setRouteId(e.target.value)}>
            <option value="">To be assigned later</option>
            {to?.routes.map((r) => (
              <option key={r.id} value={r.id}>
                {seats(r)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid min-w-0 content-start gap-4">
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">Months</legend>
          <Months all={months} ticks={ticks} onToggle={(b) => setTicks((t) => t ^ (1 << b))} />
          <p className="text-xs text-muted-foreground">
            Past months are off. This month and the coming ones are on at first.
          </p>
        </fieldset>
        {to && <FeeLine {...fee} />}
        {full && <Full bus={route.busNumber} />}
        <Reason required />
      </div>
    </ActionForm>
  );
}
