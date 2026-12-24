import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DecideChild } from "@/components/DecideChild";
import { PickerForm } from "@/components/PickerForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { decideLeavingAction } from "@/lib/actions/reregistration";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { waitingForm } from "@/lib/db/reregistration";
import { yearEndScreen } from "@/lib/db/year-end";
import { nextDay } from "@/lib/books/dates";
import { andList, firstName } from "@/lib/families/labels";
import { formatClass, formatDay, formatGrade, formatLongDate, formatPhone, formatYear } from "@/lib/format";

export const metadata: Metadata = { title: "Year end | Raiz" };

/** "31 March": a day without its year. */
const dayMonth = (iso: string) => formatLongDate(iso).slice(0, -5);

/** Y9 (stage 5): what is still open, what the night of the year's last day does, and the children who wait after it. */
export default async function YearEndPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "yearend.decide")) notFound();
  const sp = await searchParams;
  const s = await yearEndScreen(
    user,
    { institutionId: typeof sp.institution === "string" ? sp.institution : undefined },
    today(),
  );
  const { institution: inst, year, next, night, waiting } = s;
  const multi = s.institutions.length > 1;
  const here = `/students/year-end?${new URLSearchParams({ institution: inst?.id ?? "" })}`;
  const deciding = waiting.find((c) => c.enrolmentId === sp.decide);
  const grades = andList([...new Set(night.finish.map((p) => formatGrade(p.grade)))]);

  // the asking institution's own list: the form of a KG 2 child is at the other one
  const answered = `/re-registration?${new URLSearchParams({ institution: inst?.id ?? "", tab: "re_registered" })}`;
  const open =
    year && inst
      ? [
          night.unanswered.length > 0 && {
            what: `${night.unanswered.length} not answered`,
            note: "They stay here until you decide",
            href: `/re-registration?${new URLSearchParams({ institution: inst.id, tab: "not_answered" })}`,
          },
          s.noClass > 0 && {
            what: `${s.noClass} approved, no class yet`,
            note: "The academic coordinator gives the class",
            href: `/allocate?${new URLSearchParams({ year: next!.label })}`,
          },
          s.noTeacher.length > 0 && {
            what: `${andList(s.noTeacher)} ${s.noTeacher.length === 1 ? "has" : "have"} no class teacher`,
            note: "Can stay open",
            href: `/divisions?${new URLSearchParams({ institution: inst.id, grade: "all", year: next!.label })}`,
          },
          night.sent.length > 0 && {
            what: `${night.sent.length} answered, not approved yet`,
            note: "The admission officer approves them",
            href: answered,
          },
          night.rejected.length > 0 && {
            what: `${night.rejected.length} with a rejected form`,
            note: "They stay here until you decide",
            href: answered,
          },
        ].filter((r) => !!r)
      : [];

  const decide = (id: string) => (
    <Link
      prefetch={false}
      scroll={false}
      href={`${here}&decide=${id}`}
      className={buttonVariants({ variant: "secondary" })}
    >
      What happens now?
    </Link>
  );

  const nightRows = [
    {
      children: "With a place for next year",
      today: night.placed.length,
      becomes: "This year is completed. Next year starts",
    },
    {
      children: "Not coming back",
      today: night.notComing.length,
      becomes: "This year is completed. Alumni, with a leaving certificate",
    },
    { children: grades ? `Finish ${grades}` : "Finish", today: night.finish.length, becomes: "The same" },
    {
      children: "Not answered",
      today: night.unanswered.length,
      becomes: "This year is completed. The child waits on this page",
    },
    ...(night.sent.length
      ? [
          {
            children: "Answered, not approved yet",
            today: night.sent.length,
            becomes: "This year is completed. The child waits until the form is approved",
          },
        ]
      : []),
    ...(night.rejected.length
      ? [
          {
            children: "Form rejected",
            today: night.rejected.length,
            becomes: "This year is completed. The child waits on this page",
          },
        ]
      : []),
  ];

  return (
    <Page template="list" className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        title="Year end"
        breadcrumb={[{ label: "Students", href: "/students" }, { label: "Year end" }]}
        meta={
          inst && (
            <MetaList>
              <InstitutionName name={inst.name} />
              {year && formatYear(year.label)}
              {year && `Ends ${formatDay(year.endDate)}`}
            </MetaList>
          )
        }
      />
      {inst && multi && (
        <PickerForm data-testid="pickers">
          <ScopeBar label="Scope">
            <Field label="Institution">
              <Select className="w-auto" name="institution" defaultValue={inst.id} aria-label="Institution">
                {s.institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </Field>
          </ScopeBar>
        </PickerForm>
      )}

      {!year && !waiting.length && (
        <EmptyState>{inst ? "No school year yet." : "No institution assigned yet."}</EmptyState>
      )}

      {waiting.length > 0 && (
        <Section title="Waiting for your decision">
          <ScrollBox className="min-w-0 overflow-x-auto">
            <Table
              label="Children who wait"
              rows={waiting}
              rowId={(c) => c.enrolmentId}
              empty={null}
              columns={[
                {
                  key: "name",
                  header: "Student",
                  cell: (c) => (
                    <>
                      <span className="font-semibold">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">{c.admissionNo}</span>
                    </>
                  ),
                },
                { key: "class", header: "Class", cell: (c) => formatClass(c.grade, c.division) },
                {
                  key: "parent",
                  header: "Parent",
                  cell: (c) => (
                    <>
                      {c.parent.name}
                      {c.parent.mobile && (
                        <span className="block text-xs whitespace-nowrap text-muted-foreground">
                          {formatPhone(c.parent.mobile)}
                        </span>
                      )}
                    </>
                  ),
                },
                {
                  key: "answer",
                  header: "Answer",
                  cell: (c) =>
                    c.answer !== "re_register"
                      ? "Not answered"
                      : waitingForm(c)
                        ? "Re-registered, not approved yet"
                        : "Form rejected",
                },
                {
                  key: "action",
                  header: "",
                  type: "actions",
                  cell: (c) => <div className="flex justify-end max-sm:hidden">{decide(c.enrolmentId)}</div>,
                },
              ]}
              rowAfter={(c) => (
                <tr className="border-b border-border sm:hidden">
                  <td colSpan={5} className="px-3 py-2">
                    {decide(c.enrolmentId)}
                  </td>
                </tr>
              )}
            />
          </ScrollBox>
          <p className="mt-2 text-sm text-muted-foreground">
            A child who waits here has no class, no bus and no new fees until you decide. The parent still sees the old
            year.
          </p>
        </Section>
      )}

      {year && (
        <>
          <Section title="Still open">
            {open.length ? (
              <ul className="grid gap-3" data-testid="still-open">
                {open.map((r) => (
                  <li key={r.what} className="flex items-center justify-between gap-2">
                    <span className="grid min-w-0 justify-items-start gap-1">
                      <Badge role="warning">
                        {/* the classes without a teacher may be many */}
                        <span className="whitespace-normal">{r.what}</span>
                      </Badge>
                      <span className="text-xs text-muted-foreground">{r.note}</span>
                    </span>
                    <Link prefetch={false} href={r.href} className={buttonVariants({ variant: "secondary" })}>
                      Open
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">Nothing is open.</p>
            )}
          </Section>
          <Section title={`What happens on the night of ${dayMonth(year.endDate)}`}>
            <ScrollBox className="min-w-0 overflow-x-auto">
              <Table
                label="Children on the night"
                rows={nightRows}
                rowId={(r) => r.children}
                empty={null}
                columns={[
                  {
                    key: "children",
                    header: "Children",
                    cell: (r) => <span className="inline-block whitespace-normal">{r.children}</span>,
                  },
                  { key: "today", header: "Today", type: "numeric", cell: (r) => r.today },
                  {
                    key: "becomes",
                    header: "What they become",
                    // the sentence is the point of the row: on a phone it wraps instead of hiding behind a scroll
                    cell: (r) => <span className="inline-block min-w-32 whitespace-normal">{r.becomes}</span>,
                  },
                ]}
                totals={{ children: "All", today: s.all }}
              />
            </ScrollBox>
          </Section>
          <Section title={`Also on ${dayMonth(nextDay(year.endDate))}, by itself`}>
            <ul className="grid list-disc gap-1 pl-5 text-sm">
              <li>The new year is the current one on every page. The earlier year can still be chosen.</li>
              <li>The bus places of the new year take over.</li>
              <li>Staff leave counts again from zero, with the holiday list of the new year.</li>
            </ul>
          </Section>
        </>
      )}

      {deciding && (
        <DecideChild
          key={deciding.enrolmentId}
          name={deciding.name}
          firstName={firstName(deciding.name)}
          from={dayMonth(deciding.year.endDate)}
          closeHref={here}
          reRegisterHref={deciding.next?.year ? `/re-registration/${deciding.enrolmentId}` : null}
          action={decideLeavingAction.bind(null, deciding.enrolmentId)}
        />
      )}
    </Page>
  );
}
