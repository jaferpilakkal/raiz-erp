"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Hint } from "@/components/ui/help";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Field } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { useRef, useState, type FormEvent } from "react";
import { ActionForm } from "@/components/ActionForm";
import { collectAction } from "@/lib/actions/collection";
import { allocate, paidAhead } from "@/lib/fees/terms";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { buttonVariants } from "@/components/ui/button";
import { Table } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";

// "AED 500 goes ahead to Term 2 and AED 200 to Term 3": British list, no comma before "and"
const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });

type TermFigures = { n: 1 | 2 | 3; total: number; due: boolean; dueFrom: string; owed: number };

/**
 * F3's form (plan M12 decision 13): "This payment" fills as the amount is typed, with the same `allocate` the server
 * uses; the server's figures are the ones saved. Above the year's balance it shows the refusal instead of a split.
 * The fields sit in the form column and join the summary's form through `form=`, so Save payment and Cancel can sit
 * in the summary that stays in view. An amount above Pending asks once before it is saved (requirements P2.5).
 */
export function CollectForm({
  enrolmentId,
  today,
  terms,
  balance,
  dueNow,
  overpaid,
  overpaidTerms,
  modes,
  mastersLink,
}: {
  enrolmentId: string;
  today: string;
  terms: TermFigures[];
  balance: number;
  dueNow: number;
  /** Paid above a term's total and not yet carried (display only; the cap stays the balance). */
  overpaid: number;
  overpaidTerms: number[];
  modes: [string, string][];
  /** Only for those who may open Masters: the missing-TRN refusal links there. */
  mastersLink: boolean;
}) {
  const [typed, setTyped] = useState("");
  const [mode, setMode] = useState("");
  // controlled, so a refused save keeps what was typed (React resets a form's uncontrolled fields after its action)
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const amount = /^\d{1,7}$/.test(typed.trim()) ? Number(typed) : 0;
  const over = amount > balance;
  // the figures offered under Amount: each above 0, the oldest term only when it differs from Pending; a click fills
  // the box with an existing figure, nothing is filled on arrival (Q20 A)
  const oldest = terms.find((t) => t.owed > 0);
  const figures = [
    { key: "pending", label: "Pending", value: dueNow },
    ...(oldest && oldest.owed !== dueNow ? [{ key: "term", label: `Term ${oldest.n}`, value: oldest.owed }] : []),
    { key: "year", label: "Year balance", value: balance },
  ].filter((f) => f.value > 0);
  const split: [number, number, number] =
    amount && !over ? allocate(amount, terms.map((t) => t.owed) as [number, number, number]) : [0, 0, 0];
  // above Pending: the shares that land on terms not yet due; the dialog names them and its Save payment submits again
  const ahead = paidAhead(split, terms.map((t) => t.due) as [boolean, boolean, boolean]);
  const [asking, setAsking] = useState(false);
  const confirmed = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const amountBox = useRef<HTMLInputElement>(null);
  const ask = (e: FormEvent<HTMLFormElement>) => {
    if (confirmed.current || !mode || ahead.length === 0) {
      confirmed.current = false;
      return;
    }
    e.preventDefault(); // held back until the dialog answers
    form.current = e.currentTarget;
    setAsking(true);
  };
  // the form says it first: no method chosen is refused here, as the server's zod check would
  const save: typeof collectAction = (prev, form) =>
    mode
      ? collectAction(prev, form)
      : Promise.resolve({ ok: false, error: { code: "no_mode", message: "Choose a payment method" } });
  return (
    <ActionForm
      action={save}
      onSubmit={ask}
      submit={amount > 0 && !over ? `Save payment \u00b7 ${formatMoney(amount)}` : "Save payment"}
      primary
      refusalLinks={mastersLink ? { no_trn: { href: "/masters", label: "Open Masters" } } : undefined}
      after={
        <Link
          href={`/fee-collection/${enrolmentId}`}
          className={`${buttonVariants({ variant: "secondary" })} order-2 lg:col-start-2 lg:row-start-2`}
        >
          Cancel
        </Link>
      }
      className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-4 text-sm lg:grid-cols-[auto_auto_1fr_320px] lg:gap-x-3 [&>button]:order-2 [&>button]:justify-self-start lg:[&>button]:col-start-1 lg:[&>button]:row-start-2 [&>div[role=alert]]:order-4 [&>div[role=alert]]:col-span-full lg:[&>div[role=alert]]:col-span-3"
    >
      <input type="hidden" name="enrolmentId" value={enrolmentId} />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Pay ahead?"
        confirm="Save payment"
        cancel="Change amount"
        returnFocus={amountBox}
        onConfirm={() => {
          confirmed.current = true;
          form.current?.requestSubmit();
        }}
      >
        <span data-testid="ahead">
          {dueNow > 0
            ? `${formatMoney(amount)} is more than the ${formatMoney(dueNow)} due now.`
            : "Nothing is due now."}{" "}
          {AND.format(ahead.map((a, i) => `${formatMoney(a.amount)}${i ? "" : " goes ahead"} to Term ${a.term}`))}.
        </span>
      </ConfirmDialog>
      <div className="order-1 col-span-2 grid gap-4 lg:col-span-3 lg:col-start-1 lg:row-start-1">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <Field label="Amount (AED)" htmlFor="amount" required className="sm:max-w-80">
              <Input
                id="amount"
                ref={amountBox}
                name="amount"
                autoFocus
                inputMode="numeric"
                autoComplete="off"
                required
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </Field>
            {figures.length > 0 && (
              <div className="flex flex-wrap gap-2" data-testid="amount-figures">
                {figures.map((f) => (
                  <Button
                    key={f.key}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setTyped(String(f.value))}
                  >
                    {f.label} {formatMoney(f.value)}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <Field label="Received on" htmlFor="receivedOn" required className="sm:max-w-80">
            <DateField
              id="receivedOn"
              name="receivedOn"
              required
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
              max={today}
            />
          </Field>
        </div>
        <div className="grid gap-1 text-sm">
          <span className="font-medium" aria-hidden="true">
            Payment method
            <span className="ml-1 text-destructive">*</span>
          </span>
          <div>
            <SegmentedControl
              name="mode"
              legend="Payment method"
              required
              options={modes.map(([value, label]) => ({ value, label }))}
              value={mode}
              onChange={setMode}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={mode === "cheque" ? "Cheque number" : "Reference"}
            htmlFor="reference"
            required={mode !== "" && mode !== "cash"}
          >
            <Input
              id="reference"
              name="reference"
              autoComplete="off"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required={mode !== "" && mode !== "cash"}
            />
          </Field>
          <Field label="Note" htmlFor="note" required={mode === "other"}>
            <Input
              id="note"
              name="note"
              autoComplete="off"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={mode === "other"}
            />
          </Field>
        </div>
      </div>

      <div className="order-3 col-span-2 grid w-full gap-4 rounded-lg border bg-card p-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:col-span-1 lg:col-start-4 lg:row-span-3 lg:row-start-1">
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-xs text-muted-foreground">Pending</dt>
            <dd className="text-xl font-semibold" data-testid="pending-now">
              <Money value={dueNow} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Year balance</dt>
            <dd className="text-xl font-semibold">
              <Money value={balance} />
            </dd>
          </div>
        </dl>
        {overpaid > 0 && (
          <p className="-mt-2 text-xs text-muted-foreground" data-testid="year-includes-overpaid">
            Includes <Money value={overpaid} /> overpaid in {overpaidTerms.length > 1 ? "Terms" : "Term"}{" "}
            {overpaidTerms.join(" and ")}, not yet carried.{" "}
            <Link href={`/fee-collection/${enrolmentId}`} className="font-medium underline">
              Open the student&apos;s fees
            </Link>
          </p>
        )}
        <div data-testid="this-payment">
          <div className="mb-1 flex items-center gap-2">
            <p className="text-sm font-medium">This payment</p>
            <Hint label="this payment">
              It pays the oldest unpaid term first; anything more flows into the next term.
            </Hint>
          </div>
          <Table
            label="This payment by term"
            hideHeader
            rows={terms.map((t, i) => ({ t, share: split[i]! }))}
            rowId={({ t }) => String(t.n)}
            empty={null}
            columns={[
              {
                key: "term",
                header: "Term",
                cell: ({ t }) => (
                  <>
                    Term {t.n}
                    <span className="block text-xs text-muted-foreground">
                      {t.owed > 0 && t.due ? (
                        <>
                          pending <Money value={t.owed} />
                        </>
                      ) : (
                        <Money value={t.owed} />
                      )}
                      {!t.due && (
                        <>
                          {" "}
                          due <DateText value={t.dueFrom} />
                        </>
                      )}
                    </span>
                  </>
                ),
              },
              {
                key: "share",
                header: "This payment",
                type: "numeric",
                cell: ({ t, share }) => (
                  <span className="font-medium" data-testid={`share-${t.n}`}>
                    <Money value={share} />
                  </span>
                ),
              },
              {
                key: "clears",
                header: "Clears",
                type: "status",
                cell: ({ t, share }) =>
                  share > 0 && share === t.owed ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Check aria-hidden="true" className="size-3.5" />
                      clears it
                    </span>
                  ) : (
                    ""
                  ),
              },
            ]}
            totals={{ term: "Total", share: <Money value={over ? 0 : amount} /> }}
          />
          {over && (
            <p className="mt-2 text-sm font-medium text-destructive" role="status">
              That is more than the balance left for this year.
            </p>
          )}
        </div>
      </div>
    </ActionForm>
  );
}
