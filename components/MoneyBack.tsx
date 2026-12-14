"use client";

import Link from "next/link";
import { Radio } from "@/components/ui/radio";
import { Field } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-field";
import { Input, Textarea } from "@/components/ui/input";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  approveRefundRequestAction,
  cancelReceiptAction,
  carryAction,
  declineRefundRequestAction,
  refundAction,
  requestRefundAction,
} from "@/lib/actions/collection";
import { Money } from "@/components/ui/money";
import { formatMoney } from "@/lib/format";

/** "Carry to Term 3": asks once ("Carry AED 760 from Term 2 to Term 3?") in a dialog, then saves. */
export function CarryButton({ enrolmentId, term, amount }: { enrolmentId: string; term: 1 | 2; amount: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        variant="secondary"
        ref={opener}
        pending={pending}
        onClick={() => setAsking(true)}
        data-testid={`carry-${term}`}
      >
        Carry to Term {term + 1}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Carry to Term ${term + 1}?`}
        confirm="Carry"
        cancel="Back"
        returnFocus={opener}
        onConfirm={async () => {
          setError(null);
          setPending(true);
          try {
            const r = await carryAction({ enrolmentId, term, amount });
            if (!r.ok) setError(r.error.message);
          } finally {
            setPending(false);
            router.refresh(); // also after a refusal, so the box shows today's figure
          }
        }}
      >
        <p>
          Carry <Money value={amount} /> from Term {term} to Term {term + 1}?
        </p>
      </ConfirmDialog>
    </>
  );
}

const REFUND_KINDS = {
  refund: { submit: "Record refund", action: refundAction },
  request: { submit: "Request refund", action: requestRefundAction },
  approve: { submit: "Approve and record refund", action: approveRefundRequestAction },
};

/**
 * The refund box's form (F5): Amount, Date, Refund method, Reference, Reason; saves and closes the box. The officer's
 * request (`kind="request"`) is its Amount and Reason; approving one (`kind="approve"`, with `requestId`) is its
 * Date, Refund method and Reference, the amount and the reason being the request's.
 */
export function RefundForm({
  enrolmentId,
  term,
  overpaid,
  today,
  modes,
  closeHref,
  kind = "refund",
  requestId,
}: {
  enrolmentId: string;
  term: number;
  overpaid: number;
  today: string;
  modes: [string, string][];
  closeHref: string;
  kind?: keyof typeof REFUND_KINDS;
  requestId?: string;
}) {
  const asks = kind !== "approve"; // the amount and the reason
  const pays = kind !== "request"; // the date, the method and the reference
  const router = useRouter();
  const [mode, setMode] = useState("account_transfer");
  // controlled, so a refused save keeps what was typed
  const [amount, setAmount] = useState(String(overpaid));
  const [refundedOn, setRefundedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  // the limit speaks when it is crossed, not before: an inline error, and the form will not submit while it stands
  const n = Number(amount);
  const amountError =
    amount.trim() === ""
      ? undefined
      : !/^\d+$/.test(amount.trim()) || n < 1
        ? "Enter a whole number of dirhams."
        : n > overpaid
          ? `At most ${formatMoney(overpaid)}, the overpaid amount.`
          : undefined;
  useEffect(() => {
    (document.getElementById("refund-amount") as HTMLInputElement | null)?.setCustomValidity(amountError ?? "");
  }, [amountError]);
  return (
    <ActionForm
      submit={REFUND_KINDS[kind].submit}
      primary
      after={
        <Link href={closeHref} className={buttonVariants({ variant: "secondary" })}>
          Cancel
        </Link>
      }
      action={async (_prev, form) => {
        const r = await REFUND_KINDS[kind].action(Object.fromEntries(form));
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
    >
      <div className="grid w-full gap-4">
        {asks ? (
          <>
            <input type="hidden" name="enrolmentId" value={enrolmentId} />
            <input type="hidden" name="term" value={term} />
          </>
        ) : (
          <input type="hidden" name="requestId" value={requestId} />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {asks && (
            <Field label="Amount (AED)" htmlFor="refund-amount" required error={amountError}>
              <Input
                id="refund-amount"
                name="amount"
                inputMode="numeric"
                autoComplete="off"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
          )}
          {pays && (
            <Field label="Date" htmlFor="refund-date" required>
              <DateField
                id="refund-date"
                name="refundedOn"
                required
                max={today}
                value={refundedOn}
                onChange={(e) => setRefundedOn(e.target.value)}
              />
            </Field>
          )}
        </div>
        {pays && (
          <>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Refund method</legend>
              <div className="flex flex-wrap gap-x-5">
                {modes.map(([value, label]) => (
                  <Radio
                    key={value}
                    label={label}
                    name="mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => setMode(value)}
                  />
                ))}
              </div>
            </fieldset>
            <Field label="Reference" htmlFor="refund-reference" required={mode !== "cash"}>
              <Input
                id="refund-reference"
                name="reference"
                autoComplete="off"
                maxLength={100}
                required={mode !== "cash"}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </Field>
          </>
        )}
        {asks && (
          <Field label="Reason" htmlFor="refund-reason" required>
            <Textarea
              id="refund-reason"
              name="reason"
              required
              maxLength={300}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
      </div>
    </ActionForm>
  );
}

/** Declining a refund request: the reason the officer will read, then Decline. */
export function DeclineRequestForm({ requestId, closeHref }: { requestId: string; closeHref: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  return (
    <ActionForm
      submit="Decline"
      danger
      after={
        <Link href={closeHref} className={buttonVariants({ variant: "secondary" })}>
          Keep request
        </Link>
      }
      action={async (_prev, form) => {
        const r = await declineRefundRequestAction(Object.fromEntries(form));
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
    >
      <div className="grid w-full gap-4">
        <input type="hidden" name="requestId" value={requestId} />
        <Field label="Reason" htmlFor="decline-reason" required>
          <Textarea
            id="decline-reason"
            name="reason"
            required
            maxLength={300}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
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
      after={
        <Link href={closeHref} className={buttonVariants({ variant: "secondary" })}>
          {imported ? "Keep payment" : "Keep receipt"}
        </Link>
      }
      action={async (_prev, form) => {
        const r = await cancelReceiptAction(Object.fromEntries(form));
        if (r.ok) router.replace(closeHref, { scroll: false });
        return r;
      }}
    >
      <div className="grid w-full gap-4">
        <input type="hidden" name="paymentId" value={paymentId} />
        <Field label="Reason" htmlFor="cancel-reason" required>
          <Textarea
            id="cancel-reason"
            name="reason"
            required
            maxLength={300}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </div>
    </ActionForm>
  );
}
