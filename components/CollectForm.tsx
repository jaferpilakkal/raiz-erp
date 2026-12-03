"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Hint } from "@/components/ui/help";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Field } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { collectAction } from "@/lib/actions/collection";
import { allocate } from "@/lib/fees/terms";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { buttonVariants } from "@/components/ui/button";
import { Table } from "@/components/ui/table";

type TermFigures = { n: 1 | 2 | 3; total: number; due: boolean; dueFrom: string; owed: number };

/**
 * F3's form (plan M12 decision 13): "This payment" fills as the amount is typed, with the same `allocate` the server
 * uses; the server's figures are the ones saved. Above the year's balance it shows the refusal instead of a split.
 * The fields sit in the form column and join the summary's form through `form=`, so Save payment and Cancel can sit
 * in the summary that stays in view.
 */
export function CollectForm({
  enrolmentId,
  studentName,
  today,
  terms,
  balance,
  dueNow,
  modes,
  mastersLink,
}: {
  enrolmentId: string;
  studentName: string;
  today: string;
  terms: TermFigures[];
  balance: number;
  dueNow: number;
  modes: [string, string][];
  /** Only for those who may open Masters: the missing-TRN refusal links there. */
  mastersLink: boolean;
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
  const f = "collect-form";
  return (
    <div data-testid="collect" className="grid gap-6 lg:grid-cols-[minmax(0,520px)_320px] lg:items-start">
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (AED)" htmlFor="amount" required className="sm:col-span-2 sm:max-w-80">
            <Input
              id="amount"
              name="amount"
              form={f}
              autoFocus
              inputMode="numeric"
              autoComplete="off"
              required
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </Field>
          <Field label="Received on" htmlFor="receivedOn" required className="sm:max-w-80">
            <DateField
              id="receivedOn"
              name="receivedOn"
              form={f}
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
          </span>
          <div>
            <SegmentedControl
              name="mode-picker"
              legend="Payment method"
              options={modes.map(([value, label]) => ({ value, label }))}
              value={mode}
              onChange={setMode}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reference" htmlFor="reference" required={mode !== "cash"}>
            <Input
              id="reference"
              name="reference"
              form={f}
              autoComplete="off"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required={mode !== "cash"}
            />
          </Field>
          <Field label="Note" htmlFor="note" required={mode === "other"}>
            <Input
              id="note"
              name="note"
              form={f}
              autoComplete="off"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={mode === "other"}
            />
          </Field>
        </div>
      </div>

      <ActionForm
        id={f}
        action={collectAction}
        submit="Save payment"
        primary
        refusalLinks={mastersLink ? { no_trn: { href: "/masters", label: "Open Masters" } } : undefined}
        after={
          <Link href={`/fee-collection/${enrolmentId}`} className={buttonVariants({ variant: "link" })}>
            Cancel
          </Link>
        }
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4 text-sm lg:sticky lg:top-6 [&>div[role=alert]]:basis-full"
      >
        <input type="hidden" name="enrolmentId" value={enrolmentId} />
        <input type="hidden" name="mode" value={mode} />
        <div className="grid w-full gap-4">
          <p className="text-base font-semibold">{studentName}</p>
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-xs text-muted-foreground">Pending</dt>
              <dd className="text-xl font-semibold">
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
              hideCount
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
    </div>
  );
}
