// What a payer sees of a payment (P5): what is asked, and what became of it. Shared by the family's pages and a
// payment link's.
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Recheck } from "@/components/Recheck";
import { Alert } from "@/components/ui/alert";
import { InstitutionName } from "@/components/ui/institution-name";
import { Money } from "@/components/ui/money";
import type { ActionResult } from "@/lib/actions/auth";
import { formatDate, formatMoney, formatPaid } from "@/lib/format";
import type { InstitutionTone } from "@/lib/institutions";

export type PayRow = { key: string; name: string; of: string | null; amount: number };

/** "Pay AED 1,800", each child with what it is for, and Continue to Nomod. */
export function PayAsk({
  institutionName,
  tone,
  rows,
  action,
  hidden,
}: {
  institutionName: string;
  tone?: InstitutionTone;
  rows: PayRow[];
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  hidden: Record<string, string>;
}) {
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return (
    <div className="grid gap-4" data-testid="pay-ask">
      <header className="grid justify-items-start">
        <h1 className="text-2xl font-semibold text-brand-deep">Pay {formatMoney(total)}</h1>
        <p className="text-sm text-muted-foreground">
          <InstitutionName name={institutionName} tone={tone} />
        </p>
      </header>
      <ul data-surface="" className="grid divide-y divide-border border-y border-border max-md:border-y-0">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-4 py-3">
            <span className="grid">
              <strong className="font-semibold">{r.name}</strong>
              {r.of && <span className="text-sm text-muted-foreground">{r.of}</span>}
            </span>
            <span className="text-lg font-semibold">
              <Money value={r.amount} bare />
            </span>
          </li>
        ))}
      </ul>
      <ActionForm action={action} submit="Continue to Nomod" primary className="grid justify-items-start gap-2">
        {Object.entries({ ...hidden, amount: String(total) }).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
      </ActionForm>
      <p className="text-sm text-muted-foreground">You pay on Nomod’s page and come back here.</p>
    </div>
  );
}

/** A payer back from Nomod without having paid. */
export function NotPaid({ pay }: { pay: string | string[] | undefined }) {
  if (pay !== "cancelled" && pay !== "failed") return null;
  return (
    <Alert tone="warning">
      {pay === "cancelled" ? "The payment was cancelled." : "The payment did not go through."} Nothing was taken.
    </Alert>
  );
}

/**
 * Back from Nomod: "Thank you" (with `receipts` where the payer may open them), "Waiting for Nomod", which looks again
 * by itself, or what became of a payment the school has still to place.
 */
export function PayOutcome({
  status,
  paidFils,
  paidAt,
  currency,
  receipts,
  children,
}: {
  status: "waiting" | "paid" | "to_match" | "matched" | "paid_back";
  paidFils: number | null;
  paidAt: Date | null;
  currency: string;
  receipts?: ReactNode;
  /** The way on: Back to Fees. */
  children?: ReactNode;
}) {
  if (status === "waiting")
    return (
      <div className="grid justify-items-start gap-3" data-testid="pay-waiting">
        <h1 className="text-2xl font-semibold text-brand-deep">Waiting for Nomod</h1>
        <Alert tone="warning">Nomod has not confirmed this payment yet. This can take a few minutes.</Alert>
        <p className="text-muted-foreground">
          You can close this page. The receipt comes by email once it is confirmed. Please do not pay a second time.
        </p>
        <Recheck />
        {children}
      </div>
    );
  const received = status === "paid" || status === "matched";
  return (
    <div className="grid justify-items-start gap-3" data-testid="pay-done">
      <h1 className="text-2xl font-semibold text-brand-deep">{status === "paid_back" ? "Paid back" : "Thank you"}</h1>
      <p>
        We received {formatPaid(paidFils!, currency)} on{" "}
        {formatDate(paidAt!.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }))}.
      </p>
      {status === "to_match" && <p>The school will confirm it. Please do not pay a second time.</p>}
      {status === "paid_back" && <p>The school has paid it back.</p>}
      {received && receipts}
      {received && <p className="text-muted-foreground">The receipts are also in your email.</p>}
      {children}
    </div>
  );
}
