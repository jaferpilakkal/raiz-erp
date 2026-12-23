import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkFrame, LinkGone } from "@/components/family/link";
import { NotPaid, PayAsk } from "@/components/family/pay";
import { payByLinkAction } from "@/lib/actions/family-pay";
import { today } from "@/lib/db/applications";
import { familyOwed } from "@/lib/db/family/fees";
import { accountOf, openLink, payYears } from "@/lib/db/online";
import { firstName } from "@/lib/families/labels";
import { allocate } from "@/lib/fees/terms";
import { amountOf } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Pay | Raiz", robots: { index: false, follow: false } };

/**
 * A payment link (P12): P5's first screen for its one child, with today's amount. No login, and opening it writes
 * nothing, so a chat's preview costs nothing.
 */
export default async function PayLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ pay?: string | string[] }>;
}) {
  const { token } = await params;
  const { pay } = await searchParams;
  const link = await openLink(token);
  if (!link) return <LinkGone />;
  const day = today();
  const [year] = await payYears([link.enrolmentId], day);
  const account = await accountOf(link.institutionId);
  if (!year || !account) notFound();
  const owed = (await familyOwed([year], day)).get(year.enrolmentId)!;
  const amount = amountOf(owed, link.what);
  const terms = allocate(amount, owed.byTerm as [number, number, number]).flatMap((x, i) => (x ? [i + 1] : []));

  return (
    <LinkFrame>
      <NotPaid pay={pay} />
      {amount > 0 ? (
        <PayAsk
          institutionName={account.name}
          tone={account.tone}
          rows={[
            {
              key: year.enrolmentId,
              name: firstName(year.studentName),
              of: `Term${terms.length > 1 ? "s" : ""} ${terms.join(" and ")}`,
              amount,
            },
          ]}
          action={payByLinkAction.bind(null, token)}
          hidden={{}}
        />
      ) : (
        <h1 className="text-2xl font-semibold text-brand-deep">Nothing is to pay now</h1>
      )}
    </LinkFrame>
  );
}
