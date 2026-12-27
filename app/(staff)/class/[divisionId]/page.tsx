import { CalendarX2, FileText, Inbox, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Figures } from "@/components/ui/figures";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { classAbsences } from "@/lib/db/teachers/absences";
import { classPage } from "@/lib/db/teachers/class";
import { classReportCards, classTerms, timetableOf } from "@/lib/db/teachers/class-files";
import { classAccess } from "@/lib/db/teachers/classes";
import { waitingIn } from "@/lib/db/teachers/requests";
import { formatPhone } from "@/lib/format";
import { daysText } from "@/lib/hr/days";
import { reportTerm } from "@/lib/teachers/files";

export const metadata = { title: "My class" };

/** T6: the class teacher's class and its students; the coordinator opens it on the days they cover it. */
export default async function ClassPage({ params }: { params: Promise<{ divisionId: string }> }) {
  const { divisionId } = await params;
  const user = await requireUser();
  if (!z.uuid().safeParse(divisionId).success) notFound();
  const day = today();
  const access = await classAccess(user, divisionId, day);
  if (!access) notFound();
  const [c, absences, requests] = await Promise.all([
    classPage(divisionId),
    classAbsences(divisionId, access.institutionId, day),
    waitingIn(divisionId),
  ]);
  if (!c) notFound();
  const term = reportTerm(day, await classTerms(divisionId));
  const [cards, timetable] = await Promise.all([classReportCards(divisionId, term), timetableOf(divisionId)]);
  const reportCards = `/class/${divisionId}/report-cards`;
  const timetableButton = buttonVariants({ variant: "secondary", size: "sm" });
  const count = c.students.length;
  const awayToday = c.students.filter((s) => absences.get(s.enrolmentId)?.today).length;

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader
        title={c.label}
        meta={
          <MetaList>
            {count === 1 ? "1 student" : `${count} students`}
            {c.classTeacher && `Class teacher ${c.classTeacher}`}
            {c.acting && `Acting class teacher ${c.acting}`}
            <InstitutionName name={c.institution} />
          </MetaList>
        }
        actions={
          <Link href={`/class/${divisionId}/absences?dialog=record`} prefetch={false} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Record absence
            <LinkPending />
          </Link>
        }
      />
      <Figures testId="class-figures">
        <Figure
          icon={CalendarX2}
          tone={awayToday ? "warning" : "neutral"}
          label="Away today"
          value={awayToday}
          testId="figure-away"
        />
        <Figure
          icon={Inbox}
          tone={requests ? "warning" : "neutral"}
          label="Leave requests"
          value={
            <Link href="/leave-requests" prefetch={false} className="underline underline-offset-4">
              {requests}
              <span className="sr-only"> leave requests to answer</span>
            </Link>
          }
          testId="figure-requests"
        />
        <Figure
          icon={FileText}
          label={`Report cards, Term ${term}`}
          value={
            <Link href={reportCards} prefetch={false} className="underline underline-offset-4">
              {cards.size} of {count}
              <span className="sr-only"> report cards uploaded</span>
            </Link>
          }
          testId="figure-report-cards"
        />
      </Figures>
      <Section
        title="Students"
        actions={
          timetable ? (
            <a
              href={`/api/teacher-files/timetable/${timetable.id}`}
              target="_blank"
              rel="noreferrer"
              className={timetableButton}
            >
              Timetable
            </a>
          ) : (
            access.as === "teacher" && (
              <Link href={`${reportCards}#timetable`} prefetch={false} className={timetableButton}>
                Timetable
                <LinkPending />
              </Link>
            )
          )
        }
      >
        <Table
          label="Students"
          testId="class-students"
          rows={c.students}
          rowId={(s) => s.enrolmentId}
          person={(s) => s.name}
          empty={<EmptyState>No students in this class yet.</EmptyState>}
          columns={[
            {
              key: "student",
              header: "Student",
              cell: (s) => (
                <Link href={`/class/${divisionId}/students/${s.enrolmentId}`} prefetch={false} className={ROW_LINK}>
                  {s.name}
                  <LinkPending />
                </Link>
              ),
            },
            { key: "admissionNo", header: "Admission no.", phone: "hidden", cell: (s) => s.admissionNo },
            { key: "parent", header: "Parent", phone: "line", cell: (s) => s.parent ?? <Empty /> },
            {
              key: "mobile",
              header: "Mobile",
              phone: "line",
              cell: (s) =>
                s.mobile ? (
                  <a href={`tel:${s.mobile}`} className="whitespace-nowrap underline underline-offset-4">
                    {formatPhone(s.mobile)}
                  </a>
                ) : (
                  <Empty />
                ),
            },
            {
              key: "away",
              header: "Days away",
              phone: "end",
              type: "numeric",
              cell: (s) => daysText(absences.get(s.enrolmentId)?.days ?? 0),
            },
            {
              key: "note",
              header: "Note",
              phone: "pill",
              cell: (s) =>
                absences.get(s.enrolmentId)?.today ? <Badge role="warning">Away today</Badge> : (s.note ?? <Empty />),
            },
          ]}
        />
      </Section>
    </Page>
  );
}
