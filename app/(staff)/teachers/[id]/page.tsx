import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TakeOffList } from "@/components/teachers/TakeOffList";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { teacherProfile } from "@/lib/db/teachers/list";
import { formatDate, formatMonth } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";
import { daysText } from "@/lib/hr/days";

const KIND = {
  open: { role: "warning", label: "To verify" },
  paid: { role: "success", label: "Paid" },
  unpaid: { role: "neutral", label: "Unpaid" },
} as const;

/** T3, a teacher's profile: their class, leave and appraisals. Never a salary or a document. */
export default async function TeacherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ institution?: string | string[] }>;
}) {
  const [{ id }, { institution }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const chosen = typeof institution === "string" ? institution : undefined;
  const scope = await hrScope(user, chosen, ["teachers.manage"]);
  if (!scope || !z.uuid().safeParse(id).success) notFound();
  // without one in the address, the first of the reader's institutions whose list the teacher is on
  let at = scope.one;
  let t = await teacherProfile(user, at.id, id, today());
  if (!chosen)
    for (const other of scope.all.slice(1)) {
      if (t) break;
      at = other;
      t = await teacherProfile(user, at.id, id, today());
    }
  if (!t || (chosen && chosen !== at.id)) notFound();
  const list = `/teachers?institution=${at.id}`;
  const active = <Badge role={STATUS_ROLE.active}>Active</Badge>;
  const { leave } = t;

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={t.name}
        breadcrumb={[{ label: "Teachers", href: list }, { label: t.name }]}
        meta={
          <MetaList>
            {t.jobTitle}
            {t.classes.map((c) => c.label).join(", ") || null}
            <InstitutionName name={at.name} />
          </MetaList>
        }
        actions={<TakeOffList institutionId={at.id} staffId={t.id} name={t.name} frees={t.frees} backHref={list} />}
      />
      <div className="grid max-w-2xl gap-6">
        <Section title="Teacher">
          <DescriptionList
            inline
            items={[
              { label: "Status", value: active },
              { label: "Mobile", value: t.mobile },
              { label: "Email", value: t.email },
              {
                label: "Class teacher of",
                value: t.classes.map((c) => `${c.label}, since ${formatDate(c.since!)}`).join("; "),
              },
            ]}
          />
        </Section>
        {leave && (
          <Section title={`Leave, ${formatMonth(leave.from.slice(0, 7))} to ${formatMonth(leave.to.slice(0, 7))}`}>
            <div className="grid gap-3">
              <DescriptionList
                inline
                items={[
                  {
                    label: "Days off",
                    value: `${daysText(leave.totals.off)}, of which ${daysText(leave.totals.paid)} paid and ${daysText(leave.totals.unpaid)} unpaid${leave.totals.open ? `, ${daysText(leave.totals.open)} to verify` : ""}`,
                  },
                ]}
              />
              <Table
                label="Leave"
                testId="teacher-leave"
                rows={leave.rows}
                rowId={(l) => `${l.from} ${l.to} ${l.days}`}
                empty={<EmptyState>No leave this year.</EmptyState>}
                columns={[
                  { key: "from", header: "From", type: "date", cell: (l) => <DateText value={l.from} /> },
                  { key: "to", header: "To", type: "date", cell: (l) => <DateText value={l.to} /> },
                  { key: "days", header: "Days", type: "numeric", cell: (l) => daysText(l.days) },
                  {
                    key: "kind",
                    header: "Kind",
                    type: "status",
                    cell: (l) => {
                      const k = KIND[l.decision === null ? "open" : l.decision === "unpaid" ? "unpaid" : "paid"];
                      return <Badge role={k.role}>{k.label}</Badge>;
                    },
                  },
                ]}
              />
            </div>
          </Section>
        )}
        <Section title="Appraisals">
          {t.appraisals.length ? (
            <ul className="grid gap-3 text-sm">
              {t.appraisals.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-4">
                  <span>
                    <strong className="block">{periodText(a.from, a.to)}</strong>
                    <span className="text-muted-foreground">
                      {a.average === null
                        ? "To fill in"
                        : `Filled in by ${a.byYou ? "you" : (a.filledBy ?? "somebody who left")}: ${a.average} of 5`}
                    </span>
                  </span>
                  {a.opens && (
                    <Link
                      href={`/hr/appraisals/${a.id}`}
                      prefetch={false}
                      className={ROW_LINK}
                      aria-label={`Open the appraisal of ${periodText(a.from, a.to)}`}
                    >
                      Open
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>No appraisal yet.</EmptyState>
          )}
        </Section>
      </div>
    </Page>
  );
}
