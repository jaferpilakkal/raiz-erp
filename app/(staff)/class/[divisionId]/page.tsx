import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { classPage } from "@/lib/db/teachers/class";
import { classAccess } from "@/lib/db/teachers/classes";
import { formatPhone } from "@/lib/format";

export const metadata = { title: "My class" };

/** T6: the class teacher's class and its students; the coordinator opens it on the days they cover it. */
export default async function ClassPage({ params }: { params: Promise<{ divisionId: string }> }) {
  const { divisionId } = await params;
  const user = await requireUser();
  if (!z.uuid().safeParse(divisionId).success || !(await classAccess(user, divisionId, today()))) notFound();
  const c = await classPage(divisionId);
  if (!c) notFound();
  const count = c.students.length;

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
      />
      <Section title="Students">
        <Table
          label="Students"
          testId="class-students"
          rows={c.students}
          rowId={(s) => s.enrolmentId}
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
            { key: "admissionNo", header: "Admission no.", cell: (s) => s.admissionNo },
            { key: "parent", header: "Parent", cell: (s) => s.parent ?? <Empty /> },
            {
              key: "mobile",
              header: "Mobile",
              cell: (s) =>
                s.mobile ? (
                  <a href={`tel:${s.mobile}`} className="whitespace-nowrap underline underline-offset-4">
                    {formatPhone(s.mobile)}
                  </a>
                ) : (
                  <Empty />
                ),
            },
            { key: "note", header: "Note", cell: (s) => s.note ?? <Empty /> },
          ]}
        />
      </Section>
    </Page>
  );
}
