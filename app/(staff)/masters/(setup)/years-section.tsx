import Link from "next/link";
import { LinkPending } from "@/components/LinkPending";
import { ReregWindow } from "@/components/ReregWindow";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Table } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { StartFees } from "@/components/CopyFees";
import { LockSection } from "@/components/LockSection";
import { YearsFields } from "@/components/YearsFields";
import { copyYearFeesAction, saveYearsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { openingOf } from "@/lib/db/reregistration";
import { yearFees, yearsOf } from "@/lib/db/years";
import { DateText } from "@/components/ui/date-text";
import { billedLabel, termStart } from "@/lib/fees/terms";
import { formatDate, formatYear } from "@/lib/format";
import { currentAndNext } from "@/lib/years";

/**
 * An institution's own years (screen 10, ADR-048). Current is the one that contains today, and the last one once they
 * are all over: nothing to switch. The institution admin reads it (`shared` false) and opens re-registration from its
 * row (Y1), in the window `asking` shows.
 */
export async function YearsSection({
  institution,
  user,
  shared,
  asking,
}: {
  institution: { id: string; name: string };
  user: AuthUser;
  shared: boolean;
  asking: boolean;
}) {
  const day = today();
  const mayOpen = authorize(user, "rereg.open", { institutionId: institution.id }).ok;
  const [own, fees, opening] = await Promise.all([
    yearsOf([institution.id]),
    yearFees(institution.id),
    mayOpen ? openingOf(institution.id, day) : null,
  ]);
  const { current, next } = currentAndNext(own, day);
  // until its last day has passed; one that never opened (its fees were taken away) can still be given new dates
  const rereg = opening && (!opening.next.reregOpenedAt || opening.next.reregCloses! >= day) ? opening : null;
  const reregButton = rereg?.next.reregCloses ? "Change dates" : "Open re-registration";
  const here = `/masters?id=${institution.id}`;
  const title = `Academic years · ${institution.name}`;
  return (
    <>
      <LockSection
        title={title}
        fold={!asking}
        summary={current ? formatYear(current.label) : undefined}
        closed={!shared}
        onUnlock={unlockAction.bind(null, "masters", "years", institution.id)}
        onSave={saveYearsAction.bind(null, institution.id)}
        view={
          <div className="flex flex-col gap-3">
            {/* nine columns: wider than the page between 1024 and about 1110 px, where Table itself does not scroll */}
            <ScrollBox className="overflow-x-auto">
              <Table
                label={title}
                rows={own}
                rowId={(y) => y.id}
                empty="No academic year yet"
                columns={[
                  {
                    key: "year",
                    header: "Year",
                    cell: (y) => <span className="font-semibold">{formatYear(y.label)}</span>,
                  },
                  { key: "first", header: "First day", type: "date", cell: (y) => <DateText value={y.startDate} /> },
                  { key: "last", header: "Last day", type: "date", cell: (y) => <DateText value={y.endDate} /> },
                  {
                    key: "terms",
                    header: "Terms start",
                    // "1 Apr · 1 Sep · 1 Jan": a term's first day, without its year
                    cell: (y) => ([1, 2, 3] as const).map((t) => formatDate(termStart(t, y)).slice(0, -5)).join(" · "),
                  },
                  { key: "months", header: "Billed months", cell: billedLabel },
                  { key: "form", header: "Parent form", cell: (y) => (y.openOnForm ? "Open" : "Closed") },
                  { key: "fees", header: "Fees", cell: (y) => (fees.get(y.id)?.set ? <Tag>Set</Tag> : <Empty />) },
                  {
                    key: "rereg",
                    header: "Re-registration",
                    cell: (y) => (y.reregOpens ? windowText(y.reregOpens, y.reregCloses!) : <Empty />),
                  },
                  {
                    key: "now",
                    header: "Now",
                    phone: "end",
                    cell: (y) => (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        {y === current ? <Tag>Current</Tag> : y === next ? <Tag>Next</Tag> : null}
                        {y.id === rereg?.next.id && (
                          <Link
                            prefetch={false}
                            scroll={false}
                            href={`${here}&rereg=1`}
                            className={buttonVariants({ variant: "secondary", size: "sm" })}
                          >
                            {reregButton}
                            <LinkPending />
                          </Link>
                        )}
                      </span>
                    ),
                  },
                ]}
              />
            </ScrollBox>
            {shared && current && next && !fees.get(next.id)?.any && (
              <StartFees
                action={copyYearFeesAction.bind(null, institution.id)}
                year={formatYear(next.label)}
                emptyHref={`/masters/fees?inst=${institution.id}&year=${next.label}`}
              />
            )}
          </div>
        }
        fields={
          <YearsFields
            label={title}
            years={own.map(({ id, label, startDate, endDate, termMonths, openOnForm }) => ({
              id,
              label,
              startDate,
              endDate,
              termMonths,
              openOnForm,
            }))}
          />
        }
      />
      {asking && rereg && <ReregWindow institution={institution} opening={rereg} closeHref={here} />}
    </>
  );
}

/** "10 Jan to 10 Feb 2028": the first day's year only when it differs. */
const windowText = (opens: string, closes: string) =>
  `${opens.slice(0, 4) === closes.slice(0, 4) ? formatDate(opens).slice(0, -5) : formatDate(opens)} to ${formatDate(closes)}`;
