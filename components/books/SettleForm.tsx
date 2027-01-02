"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { PaymentsTable } from "@/components/books/PaymentsTable";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { settlePayoutAction } from "@/lib/actions/books";
import { canBe, type MoneyOption } from "@/lib/books/forms";
import { filsFrom } from "@/lib/books/money";
import {
  netOf,
  settlementOf,
  suggested,
  total as sum,
  WAITING,
  WAITING_KEYS,
  type Waiting,
  type WaitingKey,
} from "@/lib/books/waiting";
import { formatFils } from "@/lib/format";

/** Settles Nomod, POS or cheques (A5): every payment with its tick, what was received, and the gap as the charges. */
export function SettleForm({
  institutionId,
  today,
  waiting,
  into,
  from,
}: {
  institutionId: string;
  today: string;
  waiting: Waiting[];
  into: MoneyOption[];
  /** The unmatched amount this form was opened for. */
  from?: string;
}) {
  const of = (key: WaitingKey) => waiting.filter((w) => w.key === key);
  const banks = into.filter((o) => canBe("into", o));
  const first = WAITING_KEYS.find((key) => of(key).length) ?? "nomod_waiting";
  const start = (kind: WaitingKey) => ({
    kind,
    date: today,
    into: from ?? (banks.length === 1 ? banks[0]!.value : ""),
    arrived: null as string | null, // until somebody types
    note: "",
    ticks: null as string[] | null, // until somebody ticks, what the settlement most likely covers
  });
  const [v, setV] = useState(() => start(first));
  const set = (part: Partial<typeof v>) => setV((old) => ({ ...old, ...part }));

  // cheques are offered only while there are any
  const kinds = WAITING_KEYS.filter((key) => key !== "cheque_waiting" || of(key).length);
  const kind = kinds.includes(v.kind) ? v.kind : first;
  const cheque = kind === "cheque_waiting";
  const rows = of(kind);
  const chosen = v.ticks ?? suggested(rows);
  const covered = rows.filter((w) => chosen.includes(w.item));
  const ticks = covered.map((w) => w.item);
  const total = sum(covered);
  const to = banks.find((o) => o.value === v.into);
  const left = to?.left === undefined ? undefined : -to.left;
  // an unmatched amount is known; Nomod is offered as the payments less its fees, once each fee is known
  const net = kind === "nomod_waiting" ? netOf(covered) : null;
  const offered = left || (net && !net.unknown && net.fils) || 0;
  const arrived = v.arrived ?? (offered > 0 ? formatFils(offered) : "");
  const fils = cheque ? total : filsFrom(arrived); // a cheque clears in full
  const tick = (items: string[], on: boolean) =>
    set({ ticks: on ? [...new Set([...ticks, ...items])] : ticks.filter((t) => !items.includes(t)) });
  /** One box for several payments. */
  const many = (label: React.ReactNode, of: Waiting[]) => {
    const on = of.filter((w) => ticks.includes(w.item)).length;
    return (
      <Checkbox
        checked={on === of.length}
        ref={(el) => {
          if (el) el.indeterminate = on > 0 && on < of.length;
        }}
        onChange={(e) =>
          tick(
            of.map((w) => w.item),
            e.target.checked,
          )
        }
        label={label}
      />
    );
  };
  const days = [...new Set(rows.map((w) => w.day))]; // not Map.groupBy, which Safari has only since 17.4

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 max-md:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Section
        title={`${WAITING[kind].one} payments`}
        actions={
          <SegmentedControl
            name="kind"
            legend="Payments"
            options={kinds.map((value) => ({ value, label: WAITING[value].label }))}
            value={kind}
            onChange={(to) => setV({ ...start(to as WaitingKey), date: v.date, into: v.into })}
          />
        }
      >
        {!cheque && rows.length > 1 && (
          <div role="group" aria-label="Select" className="mb-1 flex flex-wrap items-center gap-x-5 gap-y-1 md:px-3">
            {many("All", rows)}
            {days.length > 1 &&
              days.map((day) => (
                <span key={day}>
                  {many(
                    <DateText value={day} />,
                    rows.filter((w) => w.day === day),
                  )}
                </span>
              ))}
          </div>
        )}
        <PaymentsTable
          testId="waiting"
          rows={rows}
          counted={covered}
          totalLabel={`Total, ${covered.length} selected`}
          today={today}
          tick={(w) => (
            <Checkbox
              aria-label={`Select ${w.no}`}
              checked={ticks.includes(w.item)}
              onChange={(e) => tick([w.item], e.target.checked)}
            />
          )}
        />
      </Section>
      <Section title={settlementOf(kind)}>
        <ActionForm
          action={async (prev, data) => {
            const r = await settlePayoutAction(institutionId, prev, data);
            if (r.ok) setV(start(kind));
            return r;
          }}
          keeps
          submit="Settle"
          primary
          after={
            <Button type="button" variant="secondary" onClick={() => setV(start(kind))}>
              Cancel
            </Button>
          }
        >
          <input type="hidden" name="kind" value={kind} />
          {ticks.map((item) => (
            <input key={item} type="hidden" name={`item.${item}`} value="on" />
          ))}
          <div className="mb-2 grid w-full gap-4">
            <Field label="Settlement date" required>
              <DateField
                name="date"
                value={v.date}
                max={today}
                onChange={(e) => set({ date: e.target.value })}
                required
              />
            </Field>
            <Field label="Bank account" required>
              <Select
                name="into"
                value={v.into}
                onChange={(e) => set({ into: e.target.value, arrived: null })}
                required
              >
                <option value="">Choose</option>
                {banks.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.left === undefined ? o.label : `${o.label} (${formatFils(-o.left)} left)`}
                  </option>
                ))}
              </Select>
            </Field>
            {!cheque && (
              <Field
                label="Amount received (AED)"
                error={covered.length && (fils ?? 0) > total ? `Not more than ${formatFils(total)}.` : undefined}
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
            )}
            {covered.length > 0 && (
              <dl
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 rounded-lg bg-muted p-4 text-sm [&_dd]:text-right"
                data-testid="settlement"
              >
                <dt>Payments</dt>
                <dd>
                  <Money value={total} bare fils />
                </dd>
                <dt>Amount received</dt>
                <dd>
                  <Money value={fils} bare fils />
                </dd>
                {!cheque && (
                  <>
                    <dt>{WAITING[kind].one} charges</dt>
                    <dd>
                      <Money value={fils !== null && fils <= total ? total - fils : null} bare fils />
                    </dd>
                  </>
                )}
              </dl>
            )}
            {!covered.length && !cheque && (
              <Field label="Note" required>
                <Input
                  name="note"
                  value={v.note}
                  onChange={(e) => set({ note: e.target.value })}
                  maxLength={300}
                  required
                />
              </Field>
            )}
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
