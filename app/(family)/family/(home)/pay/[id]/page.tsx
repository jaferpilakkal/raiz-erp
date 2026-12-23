import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PayOutcome } from "@/components/family/pay";
import { PARENT_LINK } from "@/components/family/parts";
import { Money } from "@/components/ui/money";
import { requireFamily } from "@/lib/auth/family";
import { familyScope } from "@/lib/db/family/children";
import { onlineOf, onlineReceipts } from "@/lib/db/online";
import { emailAfter } from "@/lib/email/after";
import { checkPayment } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Payment | Raiz" };

/** Where Nomod sends a parent back (P5): the family's own payment only. While it waits, Nomod is asked here. */
export default async function FamilyPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const family = await requireFamily();
  const { id } = await params;
  let payment = await onlineOf(id);
  if (!payment || payment.familyId !== family.familyId) notFound();
  if (payment.status === "waiting") {
    const made = await checkPayment(payment.id);
    emailAfter(
      made.map((documentId) => ({ kind: "receipt" as const, documentIds: [documentId] })),
      null,
    );
    payment = (await onlineOf(id))!;
  }
  // a payment the school gave to a child afterwards shows that receipt only if the child is this family's
  const own = new Set((await familyScope(family)).map((y) => y.enrolmentId));
  const receipts = (await onlineReceipts(payment.id)).filter((r) => own.has(r.enrolmentId) && !r.cancelledAt);

  return (
    <PayOutcome
      {...payment}
      receipts={
        <ul className="grid w-full divide-y divide-border border-y border-border" data-testid="pay-receipts">
          {receipts.map((r) => (
            <li key={r.documentId} className="flex items-center justify-between gap-4 py-2">
              <span className="grid">
                <strong className="font-semibold">{r.receiptNo}</strong>
                <span className="text-sm text-muted-foreground">
                  {r.name}, <Money value={r.amount} />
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
  );
}
