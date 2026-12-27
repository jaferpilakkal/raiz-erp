import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { AddRemark, RemarkFields, RemarkList } from "@/components/teachers/remarks";
import { AddTeacherLeave } from "@/components/teachers/AddTeacherLeave";
import { TakeOffList } from "@/components/teachers/TakeOffList";
import { TeacherStatusCell } from "@/components/teachers/TeacherStatusCell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { saveRemarksAction, unlockRemarksAction } from "@/lib/actions/teachers";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { teacherProfile } from "@/lib/db/teachers/list";
import { remarksOf } from "@/lib/db/teachers/remarks";
import { formatDate, formatMonth } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";
import { daysText } from "@/lib/hr/days";
import { leaveState } from "@/lib/teachers/labels";
import { remarksStamp } from "@/lib/workflows/teachers/remarks";

/** T3, a teacher's profile: their class, leave, appraisals and remarks. Never a salary or a document. */
export default async function TeacherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ institution?: string | string[]; dialog?: string | string[] }>;
}) {
  const [{ id }, { institution, dialog }] = await Promise.all([params, searchParams]);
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
  const here = `/teachers/${t.id}?institution=${at.id}`;
  const enters = authorize(user, "leave.enter", { institutionId: at.id }).ok;
  const { leave } = t;
  const remarks = await remarksOf(t.id, at.id);

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={t.name}
        person={t.name}
        dock
        breadcrumb={[{ label: "Teachers", href: list }, { label: t.name }]}
        meta={
          <MetaList>
            {t.jobTitle}
            {t.classes.map((c) => c.label).join(", ") || null}
            <InstitutionName name={at.name} />
          </MetaList>
        }
        actions={
          <>
            <Link href={`${here}&dialog=remark`} scroll={false} prefetch={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add remark
              <LinkPending />
            </Link>
            <TakeOffList institutionId={at.id} staffId={t.id} name={t.name} frees={t.frees} backHref={list} />
          </>
        }
      />
      <div className="grid max-w-2xl gap-6">
        <Section title="Teacher">
          <DescriptionList
            inline
            items={[
              { label: "Status", value: <TeacherStatusCell status={t.status} /> },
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
          <Section
            title={`Leave, ${formatMonth(leave.from.slice(0, 7))} to ${formatMonth(leave.to.slice(0, 7))}`}
            actions={
              enters && (
                <Link
                  href={`${here}&dialog=add`}
                  scroll={false}
                  prefetch={false}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Plus aria-hidden="true" />
                  Add leave
                  <LinkPending />
                </Link>
              )
            }
          >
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
                      const k = leaveState(l.decision);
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
        <LockSection
          title="Remarks and appreciations"
          closed={!remarks.length}
          view={<RemarkList remarks={remarks} />}
          fields={<RemarkFields remarks={remarks} seen={remarksStamp(remarks)} />}
          onSave={saveRemarksAction.bind(null, at.id, t.id)}
          onUnlock={unlockRemarksAction.bind(null, at.id, t.id)}
        />
      </div>
      {dialog === "remark" && <AddRemark institutionId={at.id} staffId={t.id} name={t.name} closeHref={here} />}
      {dialog === "add" && enters && (
        <AddTeacherLeave institutionId={at.id} day={today()} chosen={t.id} closeHref={here} />
      )}
    </Page>
  );
}
