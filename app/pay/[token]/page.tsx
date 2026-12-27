import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkFrame, LinkGone } from "@/components/family/link";
import { PayAsk } from "@/components/family/pay";
import { payByLinkAction } from "@/lib/actions/family-pay";
import { today } from "@/lib/db/applications";
import { familyYear } from "@/lib/db/family/children";
import { familyOwed } from "@/lib/db/family/fees";
import { accountOf, openLink, payYears } from "@/lib/db/online";
import { firstName } from "@/lib/families/labels";
import { allocate } from "@/lib/fees/terms";
import { formatYear } from "@/lib/format";
import { amountOf } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Pay | Raiz", robots: { index: false, follow: false } };

/**
 * A payment link (P12): P5's first screen for its one child, with today's amount. No login, and opening it writes
 * nothing, so a chat's preview costs nothing.
 */
export default async function PayLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await openLink(token);
  if (!link) return <LinkGone />;
  const day = today();
  const [year] = await payYears([link.enrolmentId], day);
  const account = await accountOf(link.institutionId);
  if (!year || !account) notFound();
  const owed = (await familyOwed([year], day)).get(year.enrolmentId)!;
  const amount = amountOf(owed, link.what);
  // two links of one family, for children of one first name, must say whose each is
  const child = await familyYear(year, year.enrolmentId, day);
  const terms = allocate(amount, owed.byTerm as [number, number, number]).flatMap((x, i) => (x ? [i + 1] : []));

  return (
    <LinkFrame>
      {amount > 0 ? (
        <PayAsk
          institutionName={account.name}
          tone={account.tone}
          rows={[
            {
              key: "child", // goes to the browser: it says nothing
              name: child?.shortName ?? firstName(year.studentName),
              of: [
                `Term${terms.length > 1 ? "s" : ""} ${terms.join(" and ")}`,
                ...(year.yearEnds < day ? [formatYear(year.yearLabel)] : []),
              ].join(", "),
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
