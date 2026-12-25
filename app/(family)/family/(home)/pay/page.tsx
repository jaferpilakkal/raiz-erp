import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PayAsk } from "@/components/family/pay";
import { payAction } from "@/lib/actions/family-pay";
import { requireFamily } from "@/lib/auth/family";
import { today } from "@/lib/db/applications";
import { familyScope } from "@/lib/db/family/children";
import { familyOwed } from "@/lib/db/family/fees";
import { accountOf } from "@/lib/db/online";
import { firstName } from "@/lib/families/labels";
import { allocate } from "@/lib/fees/terms";
import { formatYear } from "@/lib/format";
import { amountOf } from "@/lib/workflows/collection/online";

export const metadata: Metadata = { title: "Pay | Raiz" };

/** P5: one institution's children, each with what would be paid for them and the terms it would go to. */
export default async function FamilyPayPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[]; what?: string | string[] }>;
}) {
  const { institution, what: asked } = await searchParams;
  const family = await requireFamily();
  const day = today();
  const what = asked === "month" ? "month" : "all";
  const years = (await familyScope(family, day))
    .filter((y) => y.institutionId === institution)
    .sort((a, b) => a.name.localeCompare(b.name) || a.startDate.localeCompare(b.startDate));
  const account = years.length ? await accountOf(years[0]!.institutionId) : null;
  if (!account?.nomod) redirect("/family/fees");
  const owed = await familyOwed(years, day);
  const due = years.filter((y) => amountOf(owed.get(y.enrolmentId)!, what) > 0);
  if (!due.length) redirect("/family/fees");

  const rows = due.map((y) => {
    const o = owed.get(y.enrolmentId)!;
    const amount = amountOf(o, what);
    // the oldest term first, as the counter places it
    const terms = allocate(amount, o.byTerm as [number, number, number]).flatMap((x, i) => (x ? [i + 1] : []));
    // a child with something to pay in two years says which each is, and a year that is over always does
    const twice = due.filter((x) => x.studentId === y.studentId).length > 1;
    const year = twice || y.endDate < day ? formatYear(y.yearLabel) : null;
    const of = [`Term${terms.length > 1 ? "s" : ""} ${terms.join(" and ")}`, year].filter(Boolean).join(", ");
    return { key: y.enrolmentId, name: firstName(y.name), of, amount };
  });

  return (
    <PayAsk
      institutionName={account.name}
      tone={due[0]!.tone}
      rows={rows}
      action={payAction}
      hidden={{ institutionId: due[0]!.institutionId, what }}
    />
  );
}
