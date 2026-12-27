import type { Metadata } from "next";
import Link from "next/link";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { NextYear } from "@/components/family/NextYear";
import { ChildPhoto, ENTRY_LINK, PARENT_LINK } from "@/components/family/parts";
import { SENDER } from "@/components/teachers/circulars";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { notComingAction } from "@/lib/actions/family";
import { requireFamily } from "@/lib/auth/family";
import { familyHome } from "@/lib/db/family/home";
import { paysOnline } from "@/lib/db/online";
import { formatClass, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Home | Raiz" };

type Card = Awaited<ReturnType<typeof familyHome>>["cards"][number];

/** "Grade 2 A, class teacher Noor Example"; no teacher is named when the class has none. */
const classLine = ({ year, teachers }: Card) =>
  year.divisionName
    ? [
        formatClass(year.gradeName, year.divisionName),
        teachers?.classTeacher && `class teacher ${teachers.classTeacher}`,
        teachers?.acting && `acting class teacher ${teachers.acting}`,
      ]
        .filter(Boolean)
        .join(", ")
    : "Class not given yet";

/** P2, and P10 for a child who has left. */
export default async function FamilyHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const sp = await searchParams;
  const family = await requireFamily();
  const home = await familyHome(family);
  const away = home.cards.filter((c) => c.away);
  const leaving =
    sp.dialog === "leaving"
      ? home.questions.find((q) => q.enrolmentId === sp.child && (q.state === "ask" || (q.state === "sent" && q.open)))
      : undefined;
  // "Pay now" where paying online is open (gap 15); else the figures are only there to see
  const online = await paysOnline(home.cards.map((c) => c.year.institutionId));
  const toFees = (institutionIds: string[]) => (institutionIds.some((id) => online.has(id)) ? "Pay now" : "See");

  return (
    <>
      <h1 className="justify-self-start rounded-lg bg-brand-yellow px-3 py-1 text-base font-semibold text-brand-deep">
        {home.greeting}
      </h1>
      <NextYear questions={home.questions} />
      {(home.toPay || away.length > 0) && (
        <ul
          className="grid divide-y divide-border border-y border-border max-md:gap-3 max-md:divide-y-0 max-md:border-y-0"
          data-testid="family-needs"
        >
          {home.toPay && (
            // on a phone the one deep tile of the page, as what is owed is everywhere
            <li className="flex items-center justify-between gap-4 py-3 max-md:rounded-lg max-md:bg-brand-deep max-md:p-5 max-md:text-white max-md:[--ring:var(--sidebar-ring)]">
              <span className="grid justify-items-start gap-1">
                <Badge role="warning">To pay by {formatDate(home.toPay.by)}</Badge>
                <span className="text-xl font-semibold">
                  <Money value={home.toPay.amount} />
                </span>
              </span>
              <Link
                href="/family/fees"
                aria-label={online.size ? undefined : "See the fees to pay"}
                className={
                  online.size
                    ? buttonVariants({ size: "lg", className: "max-md:bg-white max-md:text-primary" })
                    : `${PARENT_LINK} max-md:text-white`
                }
              >
                {toFees(home.cards.map((c) => c.year.institutionId))}
              </Link>
            </li>
          )}
          {away.map(({ year }) => (
            <li
              key={year.enrolmentId}
              data-surface=""
              className="relative flex items-center justify-between gap-4 py-3"
            >
              <span className="grid justify-items-start gap-1">
                <Badge role="danger">{year.shortName} was away today</Badge>
                <span className="text-sm text-muted-foreground">No leave was asked for</span>
              </span>
              <Link
                href={`/family/leave?child=${year.enrolmentId}`}
                aria-label={`See the leave of ${year.shortName}`}
                className={ENTRY_LINK}
              >
                See
              </Link>
            </li>
          ))}
        </ul>
      )}
      {home.cards.map((card) => {
        const { year: y, leftOn, owed } = card;
        const page = `/family/children/${y.enrolmentId}`;
        return (
          <section
            key={y.enrolmentId}
            aria-labelledby={y.enrolmentId}
            data-testid="child-card"
            data-surface=""
            className="relative grid gap-2 border-t border-border pt-4 max-md:border-t-0"
          >
            <div className="flex items-center gap-4">
              <ChildPhoto enrolmentId={y.enrolmentId} name={y.name} hasPhoto={y.hasPhoto} />
              <div className="grid min-w-0 justify-items-start">
                <h2 id={y.enrolmentId} className="text-lg font-semibold text-brand-deep">
                  {y.name}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {leftOn ? `Left on ${formatDate(leftOn)}` : classLine(card)}
                </p>
                <p className="text-sm text-muted-foreground">
                  <InstitutionName name={y.institutionName} tone={y.tone} />
                </p>
              </div>
            </div>
            {leftOn ? (
              <dl className="grid divide-y divide-border">
                {owed && (
                  <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-2">
                    <dt className="font-semibold">Fees pending</dt>
                    <dd className="row-span-2">
                      <Link
                        href="/family/fees"
                        aria-label={`${toFees([y.institutionId])}, fees of ${y.shortName}`}
                        // the primary one is at the top, which counts what is pending here
                        className={
                          online.has(y.institutionId)
                            ? buttonVariants({ variant: "secondary", size: "lg" })
                            : PARENT_LINK
                        }
                      >
                        {toFees([y.institutionId])}
                      </Link>
                    </dd>
                    <dd className="col-start-1 text-sm">
                      <Money value={owed.amount} />, for {owed.what}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <dt className="font-semibold">Receipts and report cards</dt>
                  <dd>
                    <Link
                      href={page}
                      aria-label={`Open ${y.shortName}’s receipts and report cards`}
                      className={PARENT_LINK}
                    >
                      Open
                    </Link>
                  </dd>
                </div>
              </dl>
            ) : (
              <Link href={page} className={`justify-self-start ${ENTRY_LINK}`}>
                Open {y.shortName}’s page
              </Link>
            )}
          </section>
        );
      })}
      {home.circulars.length > 0 && (
        <Section title="Latest circulars">
          <ul className="grid divide-y divide-border" data-testid="family-circulars">
            {home.circulars.map((c) => (
              <li key={c.id} className="relative flex items-center justify-between gap-4 py-3">
                <span className="grid min-w-0 justify-items-start">
                  <strong className="font-semibold">{c.title}</strong>
                  <span className="text-sm text-muted-foreground">
                    {SENDER[c.sender]}, for {c.for}
                  </span>
                  {c.fresh && <Badge role="warning">New</Badge>}
                </span>
                <Link href={`/family/circulars/${c.id}`} aria-label={`Open ${c.title}`} className={ENTRY_LINK}>
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {leaving && (
        <Dialog title={`${leaving.year.shortName} is not coming back?`} closeHref="/family" closeButton={false}>
          <DialogForm action={notComingAction.bind(null, leaving.enrolmentId)} submit="Send" closeHref="/family">
            <Field label="Reason" required hint="Printed on the leaving certificate">
              <Textarea name="reason" rows={2} maxLength={300} required />
            </Field>
            <p className="text-sm">
              {leaving.year.shortName} stays at school until {formatDate(leaving.endDate)}. Fees and documents stay open
              until nothing is owed. If you change your mind before {formatDate(leaving.endDate)}, call the office.
            </p>
          </DialogForm>
        </Dialog>
      )}
    </>
  );
}
