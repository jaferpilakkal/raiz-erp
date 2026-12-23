import type { Metadata } from "next";
import Link from "next/link";
import { LinkFrame, LinkGone } from "@/components/family/link";
import { PayOutcome } from "@/components/family/pay";
import { PARENT_LINK } from "@/components/family/parts";
import { linkOf, onlineOf } from "@/lib/db/online";
import { emailAfter } from "@/lib/email/after";
import { checkPayment } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Payment | Raiz", robots: { index: false, follow: false } };

/** Where Nomod sends a link's payer back: Thank you or Waiting, without the receipts, which go by email. */
export default async function PayLinkPaymentPage({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  // past its 30 days too: somebody who has paid still hears what became of it
  const link = await linkOf(token);
  let payment = link ? await onlineOf(id) : null;
  if (!link || payment?.source !== "link" || !payment.parts.some((p) => p.enrolmentId === link.enrolmentId))
    return <LinkGone />;
  if (payment.status === "waiting") {
    const made = await checkPayment(payment.id);
    emailAfter(
      made.map((documentId) => ({ kind: "receipt" as const, documentIds: [documentId] })),
      null,
    );
    payment = (await onlineOf(id))!;
  }
  return (
    <LinkFrame>
      <PayOutcome {...payment}>
        {payment.status === "waiting" && (
          <Link href={`/pay/${token}`} className={PARENT_LINK}>
            Back
          </Link>
        )}
      </PayOutcome>
    </LinkFrame>
  );
}
