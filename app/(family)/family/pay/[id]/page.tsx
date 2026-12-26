import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FamilyFrame } from "@/components/family/FamilyFrame";
import { LinkFrame } from "@/components/family/link";
import { PayOutcome } from "@/components/family/pay";
import { PARENT_LINK } from "@/components/family/parts";
import { Money } from "@/components/ui/money";
import { payerOf } from "@/lib/auth/family";
import { familyScope } from "@/lib/db/family/children";
import { onlineOf, onlineReceipts } from "@/lib/db/online";
import { emailAfter } from "@/lib/email/after";
import { checkPayment } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Payment | Raiz" };

/**
 * Where Nomod sends a parent back (P5): the family's own payment only. While it waits, Nomod is asked here. Outside the
 * frame's layout, which asks for an open login: this payment may have closed it (`payerOf`).
 */
export default async function FamilyPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let payment = await onlineOf(id);
  const payer = await payerOf(payment);
  if (payer === "signed_out") redirect("/family/sign-in");
  if (!payment || payer === "other") notFound();
  if (payment.status === "waiting") {
    const made = await checkPayment(payment.id);
    emailAfter(
      made.map((documentId) => ({ kind: "receipt" as const, documentIds: [documentId] })),
      null,
    );
    payment = (await onlineOf(id))!;
  }
  // a closed login opens no document: the receipts are in the email
  if (payer === "closed")
    return (
      <LinkFrame>
        <PayOutcome {...payment} />
      </LinkFrame>
    );
  // a payment the school gave to a child afterwards shows that receipt only if the child is this family's
  const own = new Map((await familyScope(payer)).map((y) => [y.enrolmentId, y.shortName]));
  const receipts = (await onlineReceipts(payment.id)).filter((r) => own.has(r.enrolmentId) && !r.cancelledAt);

  return (
    <FamilyFrame family={payer}>
      <PayOutcome
        {...payment}
        receipts={
          <ul className="grid w-full divide-y divide-border border-y border-border" data-testid="pay-receipts">
            {receipts.map((r) => (
              <li key={r.documentId} className="flex items-center justify-between gap-4 py-2">
                <span className="grid">
                  <strong className="font-semibold">{r.receiptNo}</strong>
                  <span className="text-sm text-muted-foreground">
                    {own.get(r.enrolmentId)}, <Money value={r.amount} />
                  </span>
                </span>
                <a
                  href={`/api/family/documents/${r.documentId}?via=download`}
                  aria-label={`Download receipt ${r.receiptNo}`}
                  className={PARENT_LINK}
                >
                  Receipt
                </a>
              </li>
            ))}
          </ul>
        }
      >
        <Link href="/family/fees" className={PARENT_LINK}>
          Back to Fees
        </Link>
      </PayOutcome>
    </FamilyFrame>
  );
}
