"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Sides } from "@/components/books/Sides";
import { Worked } from "@/components/books/Worked";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { settlePayoutAction } from "@/lib/actions/books";
import { canBe, sides, type Choices, type MoneyOption } from "@/lib/books/forms";
import { filsFrom } from "@/lib/books/money";
import {
  byDay,
  netOf,
  payoutLines,
  suggested,
  WAITING,
  WAITING_KEYS,
  type Waiting,
  type WaitingKey,
} from "@/lib/books/waiting";
import { formatFils } from "@/lib/format";

/** Settles a payout or a cheque (A5): which payments it covers, what arrived, and the gap as the provider's fee. */
export function SettleForm({
  institutionId,
  today,
  waiting,
  into,
  names,
  from,
}: {
  institutionId: string;
  today: string;
  waiting: Waiting[];
  into: MoneyOption[];
  names: Choices["names"];
  /** The amount in To check this form was opened for. */
  from?: string;
}) {
  const of = (key: WaitingKey) => waiting.filter((w) => w.key === key);
  const banks = into.filter((o) => canBe("into", o));
  const first = WAITING_KEYS.find((key) => of(key).length) ?? "card_waiting";
  const start = (kind: WaitingKey) => ({
    kind,
    date: today,
    into: from ?? (banks.length === 1 ? banks[0]!.value : ""),
    arrived: null as string | null, // until somebody types
    note: "",
    ticks: null as string[] | null, // until somebody ticks, what the payout most likely covers
  });
  const [v, setV] = useState(() => start(first));
  const set = (part: Partial<typeof v>) => setV((old) => ({ ...old, ...part }));

  const cheque = v.kind === "cheque_waiting";
  const chosen = v.ticks ?? suggested(of(v.kind));
  const covered = of(v.kind).filter((w) => chosen.includes(w.item));
  const ticks = covered.map((w) => w.item);
  const total = covered.reduce((sum, w) => sum + w.fils, 0);
  const to = banks.find((o) => o.value === v.into);
  const left = to?.left === undefined ? undefined : -to.left;
  // an amount already in To check is known; a Nomod payout is offered as the payments less the fees Nomod told of
  const net = v.kind === "nomod_waiting" ? netOf(covered) : null;
  const offered = left || (net?.fils ?? 0);
  const arrived = v.arrived ?? (offered > 0 ? formatFils(offered) : "");
  const fils = cheque ? total : filsFrom(arrived); // a cheque clears in full
  const lines =
    to && fils !== null
      ? payoutLines(v.kind, covered, fils, left === undefined ? { account: to.value } : { item: to.value }, v.note)
      : null;
  const shown = lines && sides(lines, { names, money: into, open: covered.map((w) => ({ ...w, partyId: null, who: null, what: w.no, dueOn: null })) }); // prettier-ignore
  const tick = (items: string[], on: boolean) =>
    set({ ticks: on ? [...new Set([...ticks, ...items])] : ticks.filter((t) => !items.includes(t)) });

  return (
    <ActionForm
      action={async (prev, data) => {
        const r = await settlePayoutAction(institutionId, prev, data);
        if (r.ok) setV(start(v.kind));
        return r;
      }}
      keeps
      submit="Settle"
      primary
      after={
        <Button type="button" variant="secondary" onClick={() => setV(start(v.kind))}>
          Cancel
        </Button>
      }
    >
      <SegmentedControl
        name="kind"
        legend="What arrived"
        options={WAITING_KEYS.map((value) => ({
          value,
          label: value === "card_waiting" ? "Card" : WAITING[value].label,
        }))}
        value={v.kind}
        onChange={(kind) => setV({ ...start(kind as WaitingKey), date: v.date, into: v.into })}
      />
      {ticks.map((item) => (
        <input key={item} type="hidden" name={`item.${item}`} value="on" />
      ))}
      <div className="grid w-full gap-x-6 gap-y-4 sm:grid-cols-2">
        <Field label="Reached the bank on" required>
          <DateField name="date" value={v.date} max={today} onChange={(e) => set({ date: e.target.value })} required />
        </Field>
        <Field label="Into" required>
          <Select name="into" value={v.into} onChange={(e) => set({ into: e.target.value, arrived: null })} required>
            <option value="">Choose</option>
            {banks.map((o) => (
              <option key={o.value} value={o.value}>
                {o.left === undefined ? o.label : `${o.label} (${formatFils(-o.left)} left)`}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="grid gap-2 sm:col-span-2" data-testid="covers">
          <legend className="mb-1 text-sm font-semibold">
            {cheque ? "Cheques that cleared" : "Payments it covers"}
          </legend>
          {byDay(of(v.kind), today).map((row) => {
            const on = row.items.filter((item) => ticks.includes(item)).length;
            return (
              <div key={row.id} className="grid gap-1">
                <div className="flex items-center justify-between gap-4 text-sm">
                  <Checkbox
                    checked={on === row.items.length}
                    ref={(el) => {
                      if (el) el.indeterminate = on > 0 && on < row.items.length;
                    }}
                    onChange={(e) => tick(row.items, e.target.checked)}
                    label={
                      <>
                        <DateText value={row.day} />, {row.receipts}
                      </>
                    }
                  />
                  <Money value={row.fils} bare fils />
                </div>
                {row.items.length > 1 && (
                  <details className="ml-6 text-sm">
                    <summary className="min-h-6 cursor-pointer text-muted-foreground">Only some of them</summary>
                    {of(v.kind)
                      .filter((w) => row.items.includes(w.item))
                      .map((w) => (
                        <div key={w.item} className="flex items-center justify-between gap-4">
                          <Checkbox
                            checked={ticks.includes(w.item)}
                            onChange={(e) => tick([w.item], e.target.checked)}
                            label={w.no}
                          />
                          <Money value={w.fils} bare fils />
                        </div>
                      ))}
                  </details>
                )}
              </div>
            );
          })}
          {!of(v.kind).length && <p className="text-sm text-muted-foreground">Nothing is waiting here.</p>}
        </fieldset>
        {cheque ? (
          <Worked label="Amount that arrived">
            <Money value={total} fils />
          </Worked>
        ) : (
          <>
            <Field
              label="Amount that arrived (AED)"
              error={covered.length && (fils ?? 0) > total ? `Not more than ${formatFils(total)}.` : undefined}
              hint={
                net?.fils != null
                  ? net.unknown
                    ? `Less Nomod’s fee where it is known; not known for ${net.unknown} payment${net.unknown > 1 ? "s" : ""}, counted whole. Check the statement.`
                    : "The payments less Nomod’s fee. Check the statement."
                  : undefined
              }
              required
            >
              <Input
                name="arrived"
                value={arrived}
                onChange={(e) => set({ arrived: e.target.value })}
                inputMode="decimal"
                autoComplete="off"
                className="tabular-nums"
                required
              />
            </Field>
            {covered.length ? (
              <Worked label="Provider's fee">
                {fils !== null && fils <= total ? (
                  <Money value={total - fils} fils />
                ) : (
                  "Shown once the amount is typed"
                )}
              </Worked>
            ) : (
              <Field label="Note" hint="No payment is ticked: the money waits in To check under this note." required>
                <Input
                  name="note"
                  value={v.note}
                  onChange={(e) => set({ note: e.target.value })}
                  maxLength={300}
                  required
                />
              </Field>
            )}
          </>
        )}
      </div>
      <Sides to={shown?.to ?? []} from={shown?.from ?? []} />
    </ActionForm>
  );
}
