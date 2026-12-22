import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { uploadedDay, UploadWindow } from "@/components/teachers/class-files";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { uploadReportCardAction, uploadTimetableAction } from "@/lib/actions/class-files";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { classPage } from "@/lib/db/teachers/class";
import { classReportCards, classTerms, timetableOf } from "@/lib/db/teachers/class-files";
import { classAccess } from "@/lib/db/teachers/classes";
import type { Term } from "@/lib/fees/terms";
import { formatDate } from "@/lib/format";
import { reportTerm } from "@/lib/teachers/files";

export const metadata = { title: "Report cards" };

const TERMS: Term[] = [1, 2, 3];
const fileLink = (kind: "report-card" | "timetable", file: { id: string; fileName: string }) => (
  <a href={`/api/teacher-files/${kind}/${file.id}`} target="_blank" rel="noreferrer" className={ROW_LINK}>
    {file.fileName}
  </a>
);

/** T10: a term's report cards of the class, and its timetable. The class teacher uploads; a cover reads. */
export default async function ReportCardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ divisionId: string }>;
  searchParams: Promise<{ term?: string | string[]; upload?: string | string[] }>;
}) {
  const [{ divisionId }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (!z.uuid().safeParse(divisionId).success) notFound();
  const day = today();
  const access = await classAccess(user, divisionId, day);
  if (!access) notFound();
  const term = TERMS.find((t) => String(t) === sp.term) ?? reportTerm(day, await classTerms(divisionId));
  const [c, cards, timetable] = await Promise.all([
    classPage(divisionId),
    classReportCards(divisionId, term),
    timetableOf(divisionId),
  ]);
  if (!c) notFound();
  const writes = access.as === "teacher";
  const here = `/class/${divisionId}/report-cards`;
  const atTerm = `${here}?term=${term}`;
  const uploading = writes ? c.students.find((s) => s.enrolmentId === sp.upload) : undefined;

  type Row = (typeof c.students)[number];
  const button = (label: string, upload: string, of: string) => (
    <Link
      href={`${atTerm}&upload=${upload}`}
      scroll={false}
      prefetch={false}
      aria-label={of}
      className={buttonVariants({ variant: "secondary", size: "sm" })}
    >
      {label}
      <LinkPending />
    </Link>
  );
  const forChild = (s: Row) => {
    const label = cards.has(s.enrolmentId) ? "Replace" : "Upload";
    return button(label, s.enrolmentId, `${label} the report card of ${s.name}`);
  };
  const columns: Column<Row>[] = [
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
    {
      key: "card",
      header: "Report card",
      cell: (s) => {
        const card = cards.get(s.enrolmentId);
        return card ? fileLink("report-card", card) : <Empty />;
      },
    },
    {
      key: "uploaded",
      header: "Uploaded",
      type: "date",
      cell: (s) => {
        const card = cards.get(s.enrolmentId);
        return <DateText value={card && uploadedDay(card.uploadedAt)} />;
      },
    },
    ...(writes
      ? [
          {
            key: "upload",
            header: "",
            type: "actions" as const,
            cell: (s: Row) => <span className="max-sm:hidden">{forChild(s)}</span>,
          },
        ]
      : []),
  ];

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader
        title="Report cards"
        breadcrumb={[{ label: c.label, href: `/class/${divisionId}` }, { label: "Report cards" }]}
        meta={
          <MetaList>
            {c.label}
            {`Term ${term}`}
          </MetaList>
        }
      />
      <Tabs
        label="Term"
        items={TERMS.map((t) => ({ href: `${here}?term=${t}`, label: `Term ${t}`, current: t === term }))}
      />
      <Table
        label={`Report cards, Term ${term}`}
        testId="class-report-cards"
        rows={c.students}
        rowId={(s) => s.enrolmentId}
        columns={columns}
        // on a phone the last column is out of sight, so the button stands under its child
        rowAfter={
          writes
            ? (s) => (
                <tr className="border-b border-border sm:hidden">
                  <td colSpan={columns.length} className="px-3 py-2">
                    {forChild(s)}
                  </td>
                </tr>
              )
            : undefined
        }
        empty={<EmptyState>No students in this class yet.</EmptyState>}
      />
      <div id="timetable" className="max-w-2xl">
        <Section title={`Timetable of ${c.label}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm" data-testid="class-timetable">
            {timetable ? (
              <span className="grid min-w-0 gap-1 break-words">
                {fileLink("timetable", timetable)}
                <span className="text-muted-foreground">Uploaded {formatDate(uploadedDay(timetable.uploadedAt))}</span>
              </span>
            ) : (
              <EmptyState>No timetable yet.</EmptyState>
            )}
            {writes &&
              button(
                timetable ? "Replace" : "Upload",
                "timetable",
                `${timetable ? "Replace" : "Upload"} the timetable`,
              )}
          </div>
        </Section>
      </div>
      {uploading && (
        <UploadWindow
          title={`${cards.has(uploading.enrolmentId) ? "Replace" : "Upload"} report card, ${uploading.name}`}
          action={uploadReportCardAction.bind(null, divisionId, uploading.enrolmentId, term)}
          accept=".pdf"
          hint="PDF, under 2 MB."
          replaces={cards.has(uploading.enrolmentId)}
          closeHref={atTerm}
        />
      )}
      {writes && sp.upload === "timetable" && (
        <UploadWindow
          title={`${timetable ? "Replace" : "Upload"} timetable`}
          action={uploadTimetableAction.bind(null, divisionId)}
          accept=".pdf,.jpg,.jpeg,.png"
          hint="PDF, JPG or PNG, under 2 MB."
          replaces={!!timetable}
          closeHref={atTerm}
        />
      )}
    </Page>
  );
}
