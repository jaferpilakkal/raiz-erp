"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/Field";
import { collectAction } from "@/lib/actions/collection";
import { allocate } from "@/lib/fees/terms";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { buttonVariants } from "@/components/ui/button";

type TermFigures = { n: 1 | 2 | 3; total: number; due: boolean; dueFrom: string; owed: number };

/**
 * F3's form (plan M12 decision 13): "This payment" fills as the amount is typed, with the same `allocate` the server
 * uses; the server's figures are the ones saved. Above the year's balance it shows the refusal instead of a split.
 */
export function CollectForm({
  enrolmentId,
  today,
  terms,
  balance,
  dueNow,
  modes,
}: {
  enrolmentId: string;
  today: string;
  terms: TermFigures[];
  balance: number;
  dueNow: number;
  modes: [string, string][];
}) {
  const [typed, setTyped] = useState("");
  const [mode, setMode] = useState("pos");
  // controlled, so a refused save keeps what was typed (React resets a form's uncontrolled fields after its action)
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const amount = /^\d{1,7}$/.test(typed.trim()) ? Number(typed) : 0;
  const over = amount > balance;
  const split = amount && !over ? allocate(amount, terms.map((t) => t.owed) as [number, number, number]) : [0, 0, 0];
  return (
    <ActionForm action={collectAction} submit="Save payment" primary>
      <div className="grid w-full gap-4">
        <input type="hidden" name="enrolmentId" value={enrolmentId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (AED)" htmlFor="amount">
            <input
              id="amount"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              required
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Received on" htmlFor="receivedOn">
            <input
              id="receivedOn"
              name="receivedOn"
              type="date"
              required
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
              max={today}
              className={inputClass}
            />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Mode</legend>
          <div className="flex flex-wrap gap-x-5">
            {modes.map(([value, label]) => (
              <label key={value} className="inline-flex min-h-10 items-center gap-2">
                <input
                  type="radio"
                  name="mode"
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reference" htmlFor="reference">
            <input
              id="reference"
              name="reference"
              autoComplete="off"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required={mode !== "cash"}
              className={inputClass}
            />
            <span className="text-xs text-muted-foreground">Needed for every mode except Cash</span>
          </Field>
          <Field label="Note" htmlFor="note">
            <input
              id="note"
              name="note"
              autoComplete="off"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={mode === "other"}
              className={inputClass}
            />
            <span className="text-xs text-muted-foreground">optional; needed for Other</span>
          </Field>
        </div>

        <div data-testid="this-payment">
          <p className="mb-1 text-sm font-medium">This payment</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {terms.map((t, i) => (
                  <tr key={t.n} className="border-t">
                    <td className="py-1.5 pr-3">
                      Term {t.n} ·{" "}
                      {t.owed > 0 && t.due ? (
                        <>
                          pending <Money value={t.owed} />
                        </>
                      ) : (
                        <Money value={t.owed} />
                      )}
                      {!t.due && (
                        <span className="text-muted-foreground">
                          {" "}
                          · due <DateText value={t.dueFrom} />
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-right font-medium" data-testid={`share-${t.n}`}>
                      <Money value={split[i]!} />
                    </td>
                    <td className="py-1.5 pl-3 text-xs whitespace-nowrap text-muted-foreground">
                      {split[i]! > 0 && split[i] === t.owed ? "clears it" : ""}
                    </td>
                  </tr>
                ))}
                <tr className="border-t font-medium">
                  <td className="py-1.5">Total</td>
                  <td className="py-1.5 text-right">
                    <Money value={over ? 0 : amount} />
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          {over && (
            <p className="mt-2 text-sm font-medium text-destructive" role="status">
              That is more than the balance left for this year.
            </p>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Due now <Money value={dueNow} /> · year balance <Money value={balance} />. More than the year&apos;s balance
          is refused.
        </p>
        <Link
          href={`/fee-collection/${enrolmentId}`}
          className={`${buttonVariants({ variant: "link" })} order-last self-start`}
        >
          Cancel
        </Link>
      </div>
    </ActionForm>
  );
}
