"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/Field";
import { Button, buttonVariants } from "@/components/ui/button";
import { cancelReceiptAction, carryAction, refundAction } from "@/lib/actions/collection";
import { Money } from "@/components/ui/money";

/** "Carry to Term 3": asks once ("Carry 760 from Term 2 to Term 3?"), then saves. */
export function CarryButton({ enrolmentId, term, amount }: { enrolmentId: string; term: 1 | 2; amount: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!asking)
    return (
      <Button onClick={() => setAsking(true)} data-testid={`carry-${term}`}>
        Carry to Term {term + 1}
      </Button>
    );
  return (
    <div className="grid gap-2" role="group" aria-label="Confirm carry">
      <p className="text-sm font-medium">
        Carry <Money value={amount} /> from Term {term} to Term {term + 1}?
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          pending={pending}
          data-testid={`carry-${term}-yes`}
          onClick={async () => {
            setPending(true);
            const r = await carryAction({ enrolmentId, term, amount });
            setPending(false);
            if (!r.ok) setError(r.error.message);
            router.refresh(); // also after a refusal, so the box shows today's figure
          }}
        >
          Carry
        </Button>
        <Button variant="secondary" onClick={() => setAsking(false)}>
          Back
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** The refund box's form (F5): Amount, Date, Paid back by, Reference, Reason; saves and closes the box. */
export function RefundForm({
  enrolmentId,
  term,
  overpaid,
  today,
  modes,
  closeHref,
}: {
  enrolmentId: string;
  term: number;
  overpaid: number;
  today: string;
  modes: [string, string][];
  closeHref: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState("account_transfer");
  // controlled, so a refused save keeps what was typed
  const [amount, setAmount] = useState(String(overpaid));
  const [refundedOn, setRefundedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  return (
    <ActionForm
      submit="Record refund"
      primary
      action={async (_prev, form) => {
        const r = await refundAction(Object.fromEntries(form));
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
    >
      <div className="grid w-full gap-4">
        <input type="hidden" name="enrolmentId" value={enrolmentId} />
        <input type="hidden" name="term" value={term} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (AED)" htmlFor="refund-amount">
            <input
              id="refund-amount"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
            />
            <span className="text-xs text-muted-foreground">
              Up to the overpaid <Money value={overpaid} />
            </span>
          </Field>
          <Field label="Date" htmlFor="refund-date">
            <input
              id="refund-date"
              name="refundedOn"
              type="date"
              required
              max={today}
              value={refundedOn}
              onChange={(e) => setRefundedOn(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Paid back by</legend>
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
        <Field label="Reference" htmlFor="refund-reference">
          <input
            id="refund-reference"
            name="reference"
            autoComplete="off"
            maxLength={100}
            required={mode !== "cash"}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className={inputClass}
          />
          <span className="text-xs text-muted-foreground">Needed for every mode except Cash</span>
        </Field>
        <Field label="Reason" htmlFor="refund-reason">
          <textarea
            id="refund-reason"
            name="reason"
            required
            maxLength={300}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Link href={closeHref} className={`${buttonVariants({ variant: "link" })} order-last self-start`}>
          Cancel
        </Link>
      </div>
    </ActionForm>
  );
}

/** The cancel box's form (F5): the reason, then Cancel receipt (Cancel payment for one carried over, M16 Q7). */
export function CancelReceiptForm({
  paymentId,
  closeHref,
  imported = false,
}: {
  paymentId: string;
  closeHref: string;
  imported?: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  return (
    <ActionForm
      submit={imported ? "Cancel payment" : "Cancel receipt"}
      danger
      action={async (_prev, form) => {
        const r = await cancelReceiptAction(Object.fromEntries(form));
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
    >
      <div className="grid w-full gap-4">
        <input type="hidden" name="paymentId" value={paymentId} />
        <Field label="Reason" htmlFor="cancel-reason">
          <textarea
            id="cancel-reason"
            name="reason"
            required
            maxLength={300}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Link href={closeHref} className={`${buttonVariants({ variant: "link" })} order-last self-start`}>
          Back
        </Link>
      </div>
    </ActionForm>
  );
}
