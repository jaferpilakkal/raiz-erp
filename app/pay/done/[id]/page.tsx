import type { Metadata } from "next";
import { LinkFrame, LinkGone } from "@/components/family/link";
import { NotPaid, PayOutcome } from "@/components/family/pay";
import { InstitutionName } from "@/components/ui/institution-name";
import { accountOf, onlineOf } from "@/lib/db/online";
import { emailAfter } from "@/lib/email/after";
import { formatPaid } from "@/lib/format";
import { checkPayment } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Payment | Raiz", robots: { index: false, follow: false } };

/**
 * Where Nomod sends a link's payer back, by the payment's own id (Nomod is never told the link): the amount, the
 * institution and Thank you or Waiting. No name, and no receipts, which go by email.
 */
export default async function PayLinkPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pay?: string | string[] }>;
}) {
  const { id } = await params;
  const { pay } = await searchParams;
  let payment = await onlineOf(id);
  if (payment?.source !== "link") return <LinkGone />;
  if (payment.status === "waiting") {
    const made = await checkPayment(payment.id);
    emailAfter(
      made.map((documentId) => ({ kind: "receipt" as const, documentIds: [documentId] })),
      null,
    );
    payment = (await onlineOf(id))!;
  }
  const account = (await accountOf(payment.institutionId))!;
  const gaveUp = payment.status === "waiting" && (pay === "cancelled" || pay === "failed");
  return (
    <LinkFrame>
      <div className="grid gap-1">
        <p className="font-semibold">{formatPaid(payment.paidFils ?? payment.amountFils, payment.currency)}</p>
        <InstitutionName name={account.name} tone={account.tone} />
      </div>
      {gaveUp ? (
        <>
          <NotPaid pay={pay} />
          <p>Open the link you were sent to try again.</p>
        </>
      ) : (
        <PayOutcome {...payment} />
      )}
    </LinkFrame>
  );
}
