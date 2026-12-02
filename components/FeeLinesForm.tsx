"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cardTable } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { feeLinesAction, discountAction } from "@/lib/actions/collection";
import { unlockAction } from "@/lib/actions/unlock";
import { feeInput, lineKey, type PlanRow } from "@/lib/applications/fee-plan";
import { computeFeePlan, type AdmissionType, type Discount } from "@/lib/fees";
import { monthFigures } from "@/lib/fees/terms";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { formatMoney } from "@/lib/format";

const MONTHS = ["Apr", "May", "Jun", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const SPANS = [3, 4, 3];
const small = "text-xs text-muted-foreground";
const dirhams = /^\d{1,7}$/;

type Zone = { id: string; name: string; monthly: number };
type RowState = { mask: number; amount: string; removed: boolean };
/** A monthly line removed on screen 6 before approval shows with no month ticked; ticking one brings it back. */
const initial = (r: { chargeBasis: string; monthMask: number; amount: number; isRemoved: boolean }): RowState =>
  r.isRemoved && r.chargeBasis !== "one_time"
    ? { mask: 0, amount: String(r.amount), removed: false }
    : { mask: r.monthMask, amount: String(r.amount), removed: r.isRemoved };
type Add =
  | { type: "particular"; label: string; basis: "one_time" | "monthly" | ""; amount: string }
  | { type: "transport"; areaId: string };

type Plan = {
  enrolmentId: string;
  version: number;
  admissionType: AdmissionType;
  rows: PlanRow[];
  discounts: Discount[];
};

/** The same engine the server prices with; the server's figures are the ones saved. */
const priced = (p: Plan, rows: PlanRow[]) =>
  computeFeePlan(feeInput({ frozen: true, admissionType: p.admissionType, rows, discounts: p.discounts }, null));

/** F2's fee lines behind the switch (plan M13 decision 3): months ticked, amounts, ✕ on one-time rows, + Add fee. */
export function FeeLinesForm({
  view,
  zones,
  paymentsStarted,
  ...plan
}: Plan & { view: ReactNode; zones: Zone[]; paymentsStarted: boolean }) {
  const payload = useRef<unknown>(null);
  return (
    <LockSection
      title="Fee lines and months"
      view={view}
      onUnlock={() => unlockAction("enrolment", "fee_lines", plan.enrolmentId)}
      onSave={() => feeLinesAction(payload.current)}
      fields={
        <Unlocked plan={plan} zones={zones} paymentsStarted={paymentsStarted} onChange={(p) => (payload.current = p)} />
      }
    />
  );
}

// A fresh Unlocked panel on every unlock, so Cancel or a save leaves nothing behind.
function Unlocked({
  plan,
  zones,
  paymentsStarted,
  onChange,
}: {
  plan: Plan;
  zones: Zone[];
  paymentsStarted: boolean;
  onChange: (p: unknown) => void;
}) {
  const [state, setState] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(plan.rows.map((r) => [r.id, initial(r)])),
  );
  const [add, setAdd] = useState<Add | null>(null);
  const [reason, setReason] = useState("");
  const set = (id: string, patch: Partial<RowState>) => setState((s) => ({ ...s, [id]: { ...s[id]!, ...patch } }));

  const free = zones.filter((z) => !plan.rows.some((r) => r.kind === "transport" && r.areaId === z.id));
  const rows = plan.rows.map((r) => {
    const s = state[r.id]!;
    const amount = dirhams.test(s.amount) ? Number(s.amount) : r.amount;
    return {
      ...r,
      monthMask: s.mask,
      amount,
      isRemoved: s.removed,
      isOverridden: r.kind === "adhoc" ? false : r.standardAmount !== null && amount !== r.standardAmount,
    };
  });
  const before = priced(plan, plan.rows);
  const now = priced(plan, rows);
  const lineOf = new Map(now.lines.map((l) => [l.key, l]));

  // only what changed per row (feeLinesInput)
  const payloadNow = {
    enrolmentId: plan.enrolmentId,
    version: plan.version,
    rows: plan.rows.flatMap((r) => {
      const s = state[r.id]!;
      const row: { id: string; mask?: number; amount?: number; removed?: boolean } = { id: r.id };
      if (r.chargeBasis !== "one_time" && s.mask !== initial(r).mask) row.mask = s.mask;
      if (r.kind !== "tuition" && s.amount !== String(r.amount))
        row.amount = dirhams.test(s.amount.trim()) ? Number(s.amount) : NaN; // NaN: the server refuses it, never 0
      if (r.chargeBasis === "one_time" && s.removed !== r.isRemoved) row.removed = s.removed;
      return Object.keys(row).length > 1 ? [row] : [];
    }),
    // undefined, not null, when nothing is added (the schema's `add` is optional, not nullable)
    add:
      add?.type === "transport"
        ? add
        : add
          ? { ...add, basis: add.basis || undefined, amount: Number(add.amount) }
          : undefined,
    reason,
  };
  useEffect(() => {
    onChange(payloadNow); // a block: the effect must not return the payload (React would call it as a cleanup)
  });

  return (
    <div className="grid gap-4">
      <p className={small}>
        Each month is a tick box and each amount a box. One-time lines can be removed; tuition can&apos;t be removed,
        only its months unticked. The totals move as you tick.
      </p>
      <div className="overflow-x-auto">
        <table className={cardTable}>
          <thead>
            <tr>
              <th className="text-left">Particular</th>
              <th className="text-left">Charged</th>
              {MONTHS.map((m) => (
                <th key={m} className="px-1.5 text-center">
                  {m}
                </th>
              ))}
              <th className="text-right">Year (AED)</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((r, n) => {
              const s = state[r.id]!;
              const oneTime = r.chargeBasis === "one_time";
              const line = lineOf.get(lineKey(r, plan.rows));
              const figures = line && !oneTime ? monthFigures(line, now.tuition.terms) : [];
              const std = r.standardAmount !== null && Number(s.amount) !== r.standardAmount ? r.standardAmount : null;
              return (
                <tr key={r.id} className="border-t align-top" data-testid="fee-line-open">
                  <td className={`py-1.5 pr-3 ${s.removed ? "line-through" : ""}`}>
                    {r.label}
                    {r.areaName && r.kind === "transport" && <span className={`ml-1.5 ${small}`}>{r.areaName}</span>}
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    {r.kind === "tuition" ? (
                      <span className={small}>Monthly</span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <span className={small}>{oneTime ? `One-time · Term ${r.term}` : "Monthly"}</span>
                        <input
                          aria-label={`${r.label} amount`}
                          name={`amount-${n}`}
                          value={s.amount}
                          inputMode="numeric"
                          disabled={s.removed}
                          onChange={(e) => set(r.id, { amount: e.target.value })}
                          className={`${inputClass} w-20! px-2! py-1!`}
                        />
                        {std !== null && (
                          <span className={small}>
                            standard <Money value={std} />
                          </span>
                        )}
                        {oneTime && (
                          <button
                            type="button"
                            aria-label={s.removed ? `Put ${r.label} back` : `Remove ${r.label}`}
                            onClick={() => set(r.id, { removed: !s.removed })}
                            className="grid size-8 place-items-center rounded-lg border text-muted-foreground hover:border-primary hover:text-primary"
                          >
                            {s.removed ? "↺" : <X aria-hidden="true" className="size-4" />}
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  {oneTime
                    ? SPANS.map((span, i) => (
                        <td key={i} colSpan={span} className="px-1.5 text-center">
                          {r.term === i + 1 && !s.removed ? (
                            <Money value={Number(dirhams.test(s.amount) ? s.amount : r.amount)} bare />
                          ) : (
                            ""
                          )}
                        </td>
                      ))
                    : MONTHS.map((m, i) => (
                        <td key={m} className="px-1.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${r.label} ${m}`}
                            checked={!!(s.mask & (1 << i))}
                            onChange={() => set(r.id, { mask: s.mask ^ (1 << i) })}
                            className="size-4"
                          />
                          <span className={`block ${small}`}>
                            {s.mask & (1 << i) ? <Money value={figures[i] ?? 0} bare /> : ""}
                          </span>
                        </td>
                      ))}
                  <td className="py-1.5 pl-3 text-right font-medium">
                    <Money value={line?.annual ?? 0} bare />
                  </td>
                </tr>
              );
            })}
            <tr className="border-t font-medium">
              <td className="py-1.5">Term total</td>
              <td />
              {SPANS.map((span, i) => (
                <td key={i} colSpan={span} className="px-1.5 text-center" data-testid={`open-term-${i + 1}`}>
                  <Money value={now.terms[i]!} bare />
                  {now.terms[i] !== before.terms[i] && (
                    <span className={`block font-normal ${small}`}>
                      was <Money value={before.terms[i]!} bare />
                    </span>
                  )}
                </td>
              ))}
              <td className="py-1.5 pl-3 text-right">
                <Money value={now.terms.reduce((a, b) => a + b, 0)} bare />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {add ? (
        <fieldset className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
          <legend className="px-1 text-sm font-medium">+ Add fee · for this student only</legend>
          <Field label="Particular">
            <select
              value={add.type === "transport" ? "transport" : "particular"}
              onChange={(e) =>
                setAdd(
                  e.target.value === "transport"
                    ? { type: "transport", areaId: free[0]!.id }
                    : { type: "particular", label: "", basis: "", amount: "" },
                )
              }
              className={inputClass}
            >
              <option value="particular">Another fee (name it)</option>
              {free.length > 0 && <option value="transport">Transportation fee</option>}
            </select>
          </Field>
          {add.type === "transport" ? (
            <Field label="Area">
              <select
                name="add.areaId"
                value={add.areaId}
                onChange={(e) => setAdd({ type: "transport", areaId: e.target.value })}
                className={inputClass}
              >
                {free.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} · {formatMoney(z.monthly)} a month
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <>
              <Field label="Name">
                <input
                  name="add.label"
                  value={add.label}
                  maxLength={60}
                  onChange={(e) => setAdd({ ...add, label: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Charged">
                <select
                  name="add.basis"
                  value={add.basis}
                  onChange={(e) => setAdd({ ...add, basis: e.target.value as "one_time" | "monthly" })}
                  className={inputClass}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  <option value="one_time">One-time</option>
                  <option value="monthly">Monthly</option>
                </select>
              </Field>
              <Field label="Amount (AED)">
                <input
                  name="add.amount"
                  value={add.amount}
                  inputMode="numeric"
                  onChange={(e) => setAdd({ ...add, amount: e.target.value })}
                  className={inputClass}
                />
              </Field>
            </>
          )}
          <p className={`${small} sm:col-span-3`}>
            One-time: the current term. Monthly: ticked from the current month to March. The totals above do not show it
            until it is saved.
          </p>
          <button
            type="button"
            className="justify-self-start text-sm text-primary hover:underline"
            onClick={() => setAdd(null)}
          >
            Do not add
          </button>
        </fieldset>
      ) : (
        <button
          type="button"
          className="justify-self-start rounded-lg border px-3 py-2 text-sm font-medium hover:border-primary hover:text-primary"
          onClick={() => setAdd({ type: "particular", label: "", basis: "", amount: "" })}
        >
          + Add fee
        </button>
      )}

      {paymentsStarted && (
        <Field label="Reason (payments have started, so it is needed)">
          <input
            name="reason"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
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
            <input name="name" defaultValue={officer?.name ?? ""} maxLength={60} className={inputClass} />
          </Field>
          <Field label="Percent">
            <input name="percent" defaultValue={officer?.percent ?? 0} inputMode="numeric" className={inputClass} />
          </Field>
          <Field label="Flat amount (AED)">
            <input name="flat" defaultValue={officer?.flat ?? 0} inputMode="numeric" className={inputClass} />
          </Field>
          {paymentsStarted && (
            <div className="sm:col-span-3">
              <Field label="Reason (payments have started, so it is needed)">
                <input name="reason" maxLength={300} className={inputClass} />
              </Field>
            </div>
          )}
        </div>
      }
    />
  );
}
