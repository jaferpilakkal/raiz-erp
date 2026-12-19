"use client";

import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LockSection } from "@/components/LockSection";
import { MonthTicks, TermField } from "@/components/FeeTiming";
import { feeLinesAction, discountAction } from "@/lib/actions/collection";
import { unlockAction } from "@/lib/actions/unlock";
import { feeInput, lineKey, type PlanRow } from "@/lib/applications/fee-plan";
import { computeFeePlan, type AdmissionType, type Discount } from "@/lib/fees";
import { monthColumns, monthFigures, type FeeYear } from "@/lib/fees/terms";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/help";
import { Table } from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { ScrollBox } from "@/components/ui/scroll-box";

const small = "text-xs text-muted-foreground";
const dirhams = /^\d{1,7}$/;

type Zone = { id: string; name: string; monthly: number };
/** `figures`: each month's own figure as typed, "" = the usual figure (owner, 7 Dec 2026, ADR-038). */
type RowState = { mask: number; amount: string; removed: boolean; figures: string[] };
/** A monthly line removed on screen 6 before approval shows with no month ticked; ticking one brings it back. */
const initial = (r: PlanRow, months: number): RowState => {
  const figures = Array.from({ length: months }, (_, i) => String(r.monthAmounts?.[i] ?? ""));
  return r.isRemoved && r.chargeBasis !== "one_time"
    ? { mask: 0, amount: String(r.amount), removed: false, figures }
    : { mask: r.monthMask, amount: String(r.amount), removed: r.isRemoved, figures };
};
/** The typed figures as the plan keeps them: null where blank, NaN where not whole dirhams (the server refuses it). */
const figuresOf = (f: string[]) => f.map((v) => (v.trim() === "" ? null : dirhams.test(v.trim()) ? Number(v) : NaN));
type Add =
  | {
      type: "particular";
      label: string;
      basis: "one_time" | "monthly" | "";
      amount: string;
      months: number;
      term: 1 | 2 | 3;
    }
  | { type: "transport"; areaId: string; months: number };
type AddFrom = { months: number; term: 1 | 2 | 3 };

type Plan = {
  enrolmentId: string;
  version: number;
  /** The plan's own (ADR-050): its months are the columns. */
  year: FeeYear;
  admissionType: AdmissionType;
  rows: PlanRow[];
  discounts: Discount[];
};

/** The same engine the server prices with; the server's figures are the ones saved. */
const priced = (p: Plan, rows: PlanRow[]) =>
  computeFeePlan(
    feeInput({ frozen: true, year: p.year, admissionType: p.admissionType, rows, discounts: p.discounts }, null),
  );

/** F2's fee lines behind the switch (plan M13 decision 3): months ticked, amounts, a remove control on one-time rows, Add fee. */
export function FeeLinesForm({
  view,
  zones,
  addFrom,
  paymentsStarted,
  ...plan
}: Plan & { view: ReactNode; zones: Zone[]; addFrom: AddFrom; paymentsStarted: boolean }) {
  const payload = useRef<unknown>(null);
  return (
    <LockSection
      title="Fee lines and months"
      view={view}
      onUnlock={() => unlockAction("enrolment", "fee_lines", plan.enrolmentId)}
      onSave={() => feeLinesAction(payload.current)}
      fields={
        <Unlocked
          plan={plan}
          zones={zones}
          addFrom={addFrom}
          paymentsStarted={paymentsStarted}
          onChange={(p) => (payload.current = p)}
        />
      }
    />
  );
}

// A fresh Unlocked panel on every unlock, so Cancel or a save leaves nothing behind.
function Unlocked({
  plan,
  zones,
  addFrom,
  paymentsStarted,
  onChange,
}: {
  plan: Plan;
  zones: Zone[];
  addFrom: AddFrom;
  paymentsStarted: boolean;
  onChange: (p: unknown) => void;
}) {
  const columns = monthColumns(plan.year);
  const was = (r: PlanRow) => initial(r, columns.at(-1)!.bit + 1);
  const [state, setState] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(plan.rows.map((r) => [r.id, was(r)])),
  );
  const [add, setAdd] = useState<Add | null>(null);
  const [reason, setReason] = useState("");
  const set = (id: string, patch: Partial<RowState>) => setState((s) => ({ ...s, [id]: { ...s[id]!, ...patch } }));

  const free = zones.filter((z) => !plan.rows.some((r) => r.kind === "transport" && r.areaId === z.id));
  const rows = plan.rows.map((r) => {
    const s = state[r.id]!;
    const amount = dirhams.test(s.amount) ? Number(s.amount) : r.amount;
    const figures = figuresOf(s.figures).map((f) => (Number.isNaN(f) ? null : f));
    return {
      ...r,
      monthMask: s.mask,
      monthAmounts: figures.some((f) => f !== null) ? figures : null,
      amount,
      isRemoved: s.removed,
      isOverridden: r.kind === "adhoc" ? false : r.standardAmount !== null && amount !== r.standardAmount,
    };
  });
  const before = priced(plan, plan.rows);
  const now = priced(plan, rows);
  const lineOf = new Map(now.lines.map((l) => [l.key, l]));
  // each month's usual figure, the placeholder of its box
  const usual = priced(
    plan,
    rows.map((r) => ({ ...r, monthAmounts: null })),
  );
  const usualOf = new Map(usual.lines.map((l) => [l.key, monthFigures(l, usual)]));

  // only what changed per row (feeLinesInput)
  const payloadNow = {
    enrolmentId: plan.enrolmentId,
    version: plan.version,
    rows: plan.rows.flatMap((r) => {
      const s = state[r.id]!;
      const row: { id: string; mask?: number; amount?: number; removed?: boolean; figures?: (number | null)[] } = {
        id: r.id,
      };
      if (r.chargeBasis !== "one_time" && s.mask !== was(r).mask) row.mask = s.mask;
      if (r.kind !== "tuition" && s.amount !== String(r.amount))
        row.amount = dirhams.test(s.amount.trim()) ? Number(s.amount) : NaN; // NaN: the server refuses it, never 0
      if (r.chargeBasis === "one_time" && s.removed !== r.isRemoved) row.removed = s.removed;
      if (r.chargeBasis !== "one_time" && s.figures.join() !== was(r).figures.join())
        row.figures = figuresOf(s.figures);
      return Object.keys(row).length > 1 ? [row] : [];
    }),
    // undefined, not null, when nothing is added (the schema's `add` is optional, not nullable)
    add:
      add?.type === "transport"
        ? add
        : add
          ? {
              type: add.type,
              label: add.label,
              basis: add.basis || undefined,
              amount: Number(add.amount),
              months: add.basis === "monthly" ? add.months : undefined,
              term: add.basis === "one_time" ? add.term : undefined,
            }
          : undefined,
    reason,
  };
  useEffect(() => {
    onChange(payloadNow); // a block: the effect must not return the payload (React would call it as a cleanup)
  });

  return (
    <div className="grid gap-4">
      {/* tighter cells than a list's, so the months and the year fit beside each other at 1440 px */}
      {/* below 1024 px it scrolls sideways: the fee's name stays in place, so nobody changes the wrong one */}
      <ScrollBox className="overflow-x-auto max-lg:scroll-pl-28 [&_td]:px-1 [&_th]:px-1 max-lg:[&_tbody_tr>:first-child]:bg-background max-lg:[&_tr>:first-child]:sticky max-lg:[&_tr>:first-child]:left-0 max-lg:[&_tr>:first-child]:z-20 max-lg:[&_tr>:first-child]:max-w-28 max-lg:[&_tr>:first-child]:whitespace-normal">
        <Table
          label="Fee lines"
          rows={plan.rows.map((r, n) => ({ r, n }))}
          rowId={({ r }) => r.id}
          rowTestId={() => "fee-line-open"}
          empty={null}
          columns={[
            {
              key: "particular",
              header: "Particular",
              cell: ({ r }) => (
                <span className={state[r.id]!.removed ? "line-through" : ""}>
                  {r.label}
                  {r.areaName && r.kind === "transport" && <span className={`ml-2 ${small}`}>{r.areaName}</span>}
                </span>
              ),
            },
            {
              key: "charged",
              header: "Charged",
              cell: ({ r, n }) => {
                const s = state[r.id]!;
                const oneTime = r.chargeBasis === "one_time";
                const std =
                  r.standardAmount !== null && Number(s.amount) !== r.standardAmount ? r.standardAmount : null;
                return r.kind === "tuition" ? (
                  <span className={small}>Monthly</span>
                ) : (
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <span className={small}>{oneTime ? `One-time, Term ${r.term}` : "Monthly"}</span>
                    <Input
                      aria-label={`${r.label} amount`}
                      name={`amount-${n}`}
                      value={s.amount}
                      inputMode="numeric"
                      disabled={s.removed}
                      onChange={(e) => set(r.id, { amount: e.target.value })}
                      className="w-16 px-2 py-1"
                    />
                    {std !== null && (
                      <span className={small}>
                        standard <Money value={std} />
                      </span>
                    )}
                    {oneTime && (
                      <Tooltip content={s.removed ? "Put this fee back" : "Remove this fee"}>
                        <Button
                          type="button"
                          variant="icon"
                          size="icon"
                          aria-label={s.removed ? `Put ${r.label} back` : `Remove ${r.label}`}
                          onClick={() => set(r.id, { removed: !s.removed })}
                        >
                          {s.removed ? <RotateCcw aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                        </Button>
                      </Tooltip>
                    )}
                  </span>
                );
              },
            },
            ...columns.map(({ bit, name: m, term, span }) => ({
              key: `m${bit}`,
              header: m,
              type: "numeric" as const,
              cell: ({ r }: { r: PlanRow; n: number }) => {
                const s = state[r.id]!;
                if (r.chargeBasis === "one_time") {
                  // a one-time fee sits under its term: one cell across that term's months
                  if (!span) return "";
                  return {
                    span,
                    content:
                      r.term === term && !s.removed ? (
                        <Money value={Number(dirhams.test(s.amount) ? s.amount : r.amount)} bare />
                      ) : (
                        ""
                      ),
                  };
                }
                const ticked = !!(s.mask & (1 << bit));
                return (
                  <div className="grid justify-items-end gap-1">
                    <Checkbox
                      aria-label={`${r.label} ${m}`}
                      checked={ticked}
                      onChange={() => set(r.id, { mask: s.mask ^ (1 << bit) })}
                    />
                    {ticked && (
                      // empty: the usual figure, shown as the placeholder (ADR-038)
                      <Input
                        aria-label={`Amount for ${m}, ${r.label}`}
                        value={s.figures[bit]}
                        placeholder={String(usualOf.get(lineKey(r, plan.rows))?.[bit] ?? "")}
                        inputMode="numeric"
                        onChange={(e) =>
                          set(r.id, { figures: s.figures.map((f, j) => (j === bit ? e.target.value : f)) })
                        }
                        className="w-12 px-1 py-1 text-right text-xs"
                      />
                    )}
                  </div>
                );
              },
            })),
            {
              key: "year",
              header: "Year (AED)",
              type: "numeric" as const,
              cell: ({ r }) => (
                <span className="font-semibold">
                  <Money value={lineOf.get(lineKey(r, plan.rows))?.annual ?? 0} bare />
                </span>
              ),
            },
          ]}
          totals={{
            particular: "Term total",
            ...Object.fromEntries(
              columns
                .filter((c) => c.span)
                .map(({ bit, term, span }) => [
                  `m${bit}`,
                  {
                    span,
                    content: (
                      <div data-testid={`open-term-${term}`}>
                        <Money value={now.terms[term - 1]!} bare />
                        {now.terms[term - 1] !== before.terms[term - 1] && (
                          <span className={`block font-normal ${small}`}>
                            was <Money value={before.terms[term - 1]!} bare />
                          </span>
                        )}
                      </div>
                    ),
                  },
                ]),
            ),
            year: <Money value={now.terms.reduce((a, b) => a + b, 0)} bare />,
          }}
        />
      </ScrollBox>

      {add ? (
        <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
          <legend className="px-2 text-sm font-semibold">
            <span className="inline-flex items-center gap-2">
              Add fee
              <Hint label="Add fee">For this student only.</Hint>
            </span>
          </legend>
          <Field label="Particular">
            <Select
              value={add.type === "transport" ? "transport" : "particular"}
              onChange={(e) =>
                setAdd(
                  e.target.value === "transport"
                    ? { type: "transport", areaId: free[0]!.id, months: addFrom.months }
                    : { type: "particular", label: "", basis: "", amount: "", ...addFrom },
                )
              }
            >
              <option value="particular">Another fee (name it)</option>
              {free.length > 0 && <option value="transport">Transportation fee</option>}
            </Select>
          </Field>
          {add.type === "transport" ? (
            <Field label="Area">
              <Select name="add.areaId" value={add.areaId} onChange={(e) => setAdd({ ...add, areaId: e.target.value })}>
                {free.map((z) => (
                  <option key={z.id} value={z.id}>
                    {`${z.name}, ${formatMoney(z.monthly)} a month`}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <>
              <Field label="Name">
                <Input
                  name="add.label"
                  value={add.label}
                  maxLength={60}
                  onChange={(e) => setAdd({ ...add, label: e.target.value })}
                />
              </Field>
              <Field label="Charged">
                <Select
                  name="add.basis"
                  value={add.basis}
                  onChange={(e) => setAdd({ ...add, basis: e.target.value as "one_time" | "monthly" })}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  <option value="one_time">One-time</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </Field>
              <Field label="Amount (AED)">
                <Input
                  name="add.amount"
                  value={add.amount}
                  inputMode="numeric"
                  onChange={(e) => setAdd({ ...add, amount: e.target.value })}
                />
              </Field>
            </>
          )}
          {(add.type === "transport" || add.basis === "monthly") && (
            <div className="sm:col-span-3">
              <MonthTicks year={plan.year} mask={add.months} onChange={(months) => setAdd({ ...add, months })} />
            </div>
          )}
          {add.type === "particular" && add.basis === "one_time" && (
            <TermField value={add.term} onChange={(term) => setAdd({ ...add, term })} />
          )}
          <Button type="button" variant="link" className="justify-self-start" onClick={() => setAdd(null)}>
            Do not add
          </Button>
        </fieldset>
      ) : (
        <Button
          type="button"
          variant="secondary"
          className="justify-self-start"
          onClick={() => setAdd({ type: "particular", label: "", basis: "", amount: "", ...addFrom })}
        >
          <Plus aria-hidden="true" />
          Add fee
        </Button>
      )}

      {paymentsStarted && (
        <Field label="Reason" required>
          <Input
            name="reason"
            aria-required="true"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      )}
    </div>
  );
}

/** F2's officer discount behind its own switch, as screen 6's box; the sibling discount stays as frozen (decision 4). */
export function DiscountForm({
  enrolmentId,
  version,
  officer,
  sibling,
  paymentsStarted,
  view,
}: {
  enrolmentId: string;
  version: number;
  officer: { name: string; percent: number; flat: number } | null;
  sibling: { percent: number; flat: number } | null;
  paymentsStarted: boolean;
  view: ReactNode;
}) {
  return (
    <LockSection
      title="Discounts"
      view={view}
      onUnlock={() => unlockAction("enrolment", "discounts", enrolmentId)}
      onSave={(f) =>
        discountAction({
          enrolmentId,
          version,
          name: f.get("name"),
          percent: Number(f.get("percent")),
          flat: Number(f.get("flat")),
          reason: f.get("reason") ?? "",
        })
      }
      fields={
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <p className="text-sm sm:col-span-3">
            Sibling: {sibling ? `${sibling.percent}% on tuition fee, as it was verified` : <Empty />}
          </p>
          <Field label="Officer discount">
            <Input name="name" defaultValue={officer?.name ?? ""} maxLength={60} />
          </Field>
          <Field label="Percent">
            <Input name="percent" defaultValue={officer?.percent ?? 0} inputMode="numeric" />
          </Field>
          <Field label="Flat amount (AED)">
            <Input name="flat" defaultValue={officer?.flat ?? 0} inputMode="numeric" />
          </Field>
          {paymentsStarted && (
            <div className="sm:col-span-3">
              <Field label="Reason" required>
                <Input name="reason" aria-required="true" maxLength={300} />
              </Field>
            </div>
          )}
        </div>
      }
    />
  );
}
