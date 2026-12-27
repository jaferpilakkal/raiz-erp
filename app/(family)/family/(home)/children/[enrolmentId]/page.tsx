import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { ChildPhoto, PARENT_LINK } from "@/components/family/parts";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { Money } from "@/components/ui/money";
import { Radio } from "@/components/ui/radio";
import { Section } from "@/components/ui/section";
import type { Role } from "@/components/ui/status-roles";
import { askChangeAction, takeBackChangeAction } from "@/lib/actions/family";
import { requireFamily } from "@/lib/auth/family";
import { today } from "@/lib/db/applications";
import { childPage } from "@/lib/db/family/child";
import { ABOUT } from "@/lib/families/labels";
import { formatClass, formatDate, formatPhone } from "@/lib/format";

export const metadata: Metadata = { title: "My child | Raiz" };

type Child = NonNullable<Awaited<ReturnType<typeof childPage>>>;

const OUTCOME: Record<NonNullable<Child["requests"][number]["outcome"]> | "waiting", { role: Role; word: string }> = {
  waiting: { role: "warning", word: "Waiting" },
  answered: { role: "success", word: "Done" },
  declined: { role: "danger", word: "Declined" },
  taken_back: { role: "neutral", word: "Taken back" },
  closed: { role: "neutral", word: "Closed" },
};

const day = (at: Date) => formatDate(today(at));

/** One file to fetch: what it is, what says so under it, and Download. */
function FileRow({ title, note, href, label }: { title: string; note?: string; href: string; label: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <span className="grid min-w-0">
        <strong className="font-semibold">{title}</strong>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </span>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={label}
        className={buttonVariants({ variant: "secondary", size: "lg" })}
      >
        <Download aria-hidden="true" />
        Download
      </a>
    </li>
  );
}

const Files = ({ none, children }: { none: string; children: ReactNode[] }) =>
  children.length ? <ul className="grid divide-y divide-border">{children}</ul> : <EmptyState>{none}</EmptyState>;

/** P3, and P10 for a child who has left. Read only, but for asking the office for a change. */
export default async function ChildPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ enrolmentId }, { dialog }] = await Promise.all([params, searchParams]);
  const family = await requireFamily();
  const child = await childPage(family, enrolmentId);
  if (!child) notFound();
  const { year: y, school } = child;
  const here = `/family/children/${y.enrolmentId}`;
  const klass = formatClass(y.gradeName, y.divisionName);
  const teacher = [
    school?.teachers?.classTeacher,
    school?.teachers?.acting && `acting class teacher ${school.teachers.acting}`,
  ]
    .filter(Boolean)
    .join(", ");
  const see = (value: string, page: "leave" | "transport", label: string) => (
    <span className="flex flex-wrap items-center gap-x-3">
      {value}
      <Link href={`/family/${page}?child=${y.enrolmentId}`} aria-label={label} className={PARENT_LINK}>
        See
      </Link>
    </span>
  );
  const parent = (p: Child["father"]) => p && [p.name, p.mobile && formatPhone(p.mobile)].filter(Boolean).join(", ");

  return (
    <>
      <header className="flex items-center gap-4">
        <ChildPhoto enrolmentId={y.enrolmentId} name={y.name} hasPhoto={y.hasPhoto} />
        <div className="grid min-w-0">
          <h1 className="text-2xl font-semibold text-brand-deep">{y.name}</h1>
          <p className="text-sm text-muted-foreground">
            {y.admissionNo}, {klass}
          </p>
          <p className="text-sm text-muted-foreground">
            <InstitutionName name={y.institutionName} tone={y.tone} />
          </p>
          {child.leftOn && <p className="font-semibold">Left on {formatDate(child.leftOn)}</p>}
        </div>
      </header>
      <Link
        href={`/family/fees?child=${y.enrolmentId}`}
        className={`justify-self-start ${PARENT_LINK} max-md:justify-center max-md:justify-self-stretch max-md:rounded-lg max-md:bg-secondary max-md:no-underline`}
      >
        Fees and receipts
      </Link>
      {child.owed && (
        <div data-surface="" className="border-y border-border py-3 max-md:border-y-0" data-testid="fees-pending">
          <p className="font-semibold">Fees pending</p>
          <p className="text-sm">
            <Money value={child.owed.amount} />, for {child.owed.what}
          </p>
        </div>
      )}
      {school && (
        <Section title="School">
          <DescriptionList
            inline
            items={[
              { label: "Class teacher", value: teacher },
              { label: "Days away this year", value: see(String(school.away), "leave", "See the days away") },
              { label: "Bus", value: see(school.bus ?? "Does not use the bus", "transport", "See the bus") },
            ]}
          />
        </Section>
      )}
      <Section title="Remarks and appreciations">
        {child.remarks.length ? (
          <ul className="grid divide-y divide-border" data-testid="child-remarks">
            {child.remarks.map((r) => (
              <li key={r.id} className="grid justify-items-start gap-1 py-3">
                <Badge role={r.kind === "appreciation" ? "success" : "warning"}>
                  {r.kind === "appreciation" ? "Appreciation" : "Remark"}
                </Badge>
                <span className="whitespace-pre-line">{r.text}</span>
                <span className="text-sm text-muted-foreground">
                  {[r.addedBy, day(r.addedAt)].filter(Boolean).join(", ")}
                </span>
                {r.fileName && (
                  <a
                    href={`/api/family/files/remark/${r.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`break-all ${PARENT_LINK}`}
                  >
                    {r.fileName}
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>No remark yet.</EmptyState>
        )}
      </Section>
      <Section title={school ? "Report cards and timetable" : "Report cards"}>
        <Files none="No report card yet.">
          {[
            ...child.reportCards.map((c) => (
              <FileRow
                key={c.id}
                title={["Report card", `Term ${c.term}`, c.year].filter(Boolean).join(", ")}
                note={day(c.uploadedAt)}
                href={`/api/family/files/report-card/${c.id}`}
                label={`Download the report card of Term ${c.term}${c.year ? `, ${c.year}` : ""}`}
              />
            )),
            ...(child.timetable
              ? [
                  <FileRow
                    key={child.timetable.id}
                    title={`Timetable of ${klass}`}
                    note={day(child.timetable.uploadedAt)}
                    href={`/api/family/files/timetable/${child.timetable.id}`}
                    label={`Download the timetable of ${klass}`}
                  />,
                ]
              : []),
          ]}
        </Files>
      </Section>
      <Section title="Documents">
        <Files none="No document yet.">
          {child.documents.map((d) => (
            <FileRow
              key={d.id}
              title={d.label}
              href={`/api/family/documents/${d.id}?download=1`}
              label={`Download the ${d.label}`}
            />
          ))}
        </Files>
      </Section>
      <Section title="Health">
        <DescriptionList
          inline
          items={[
            { label: "Conditions", value: child.health.conditions },
            { label: "Allergies", value: child.health.allergies },
            { label: "Medication", value: child.health.medication },
            { label: "Notes", value: child.health.notes },
          ]}
        />
      </Section>
      <Section title="Contacts">
        <div className="grid justify-items-start gap-4">
          <div className="w-full">
            <DescriptionList
              inline
              items={[
                { label: "Father", value: parent(child.father) },
                { label: "Mother", value: parent(child.mother) },
                { label: "Home", value: child.home },
              ]}
            />
          </div>
          {child.canAsk && (
            <Link
              href={`${here}?dialog=ask`}
              scroll={false}
              prefetch={false}
              className={buttonVariants({ variant: "secondary", size: "lg" })}
            >
              Ask for a change
              <LinkPending />
            </Link>
          )}
        </div>
      </Section>
      {!child.leftOn && child.requests.length > 0 && (
        <Section title="What you asked for">
          <ul className="grid divide-y divide-border" data-testid="family-requests">
            {child.requests.map((r) => {
              const outcome = OUTCOME[r.outcome ?? "waiting"];
              return (
                <li key={r.id} className="grid justify-items-start gap-1 py-3">
                  <strong className="font-semibold">{ABOUT[r.about]}</strong>
                  <span className="whitespace-pre-line">{r.ask}</span>
                  <span className="text-sm text-muted-foreground">Sent {day(r.askedAt)}</span>
                  <Badge role={outcome.role}>{outcome.word}</Badge>
                  {r.reason && <span className="text-sm">{r.reason}</span>}
                  {!r.outcome && <ActionForm action={takeBackChangeAction.bind(null, r.id)} submit="Take back" />}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {dialog === "ask" && child.canAsk && (
        <Dialog title="Ask for a change" closeHref={here} closeButton={false}>
          <DialogForm action={askChangeAction.bind(null, y.enrolmentId)} submit="Send" closeHref={here}>
            <fieldset className="flex flex-wrap gap-6">
              <legend className="sr-only">About</legend>
              <Radio label={ABOUT.contacts} name="about" value="contacts" defaultChecked className="min-h-11" />
              <Radio label={ABOUT.health} name="about" value="health" className="min-h-11" />
            </fieldset>
            <Field label="What should change?" required hint="The office makes the change and you get a bell.">
              <Textarea name="ask" rows={4} maxLength={1000} required />
            </Field>
          </DialogForm>
        </Dialog>
      )}
    </>
  );
}
