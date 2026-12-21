import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { AddTeacherFields } from "@/components/teachers/AddTeacherFields";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table } from "@/components/ui/table";
import { addTeacherAction } from "@/lib/actions/teachers";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { teacherCandidates, teacherList } from "@/lib/db/teachers/list";
import { daysText } from "@/lib/hr/days";

/** T2, the teachers list: everyone with the Teacher role at one institution. */
export default async function TeachersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, [
    "teachers.manage",
  ]);
  if (!scope) notFound();
  const { all, one } = scope;
  const day = today();
  const here = `/teachers?institution=${one.id}`;
  const adding = sp.dialog === "add";
  const [rows, candidates] = await Promise.all([
    teacherList(one.id, day),
    adding ? teacherCandidates(one.id, day) : null,
  ]);

  return (
    <Page template="list">
      <BooksHeader
        title="Teachers"
        count={rows.length}
        all={all}
        one={one}
        actions={
          <Link href={`${here}&dialog=add`} scroll={false} prefetch={false} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Add teacher
            <LinkPending />
          </Link>
        }
      />
      <Table
        label="Teachers"
        testId="teachers"
        rows={rows}
        rowId={(t) => t.id}
        empty={<EmptyState centered>No teachers yet.</EmptyState>}
        columns={[
          {
            key: "name",
            header: "Teacher",
            cell: (t) => (
              <Link prefetch={false} href={`/teachers/${t.id}?institution=${one.id}`} className={ROW_LINK}>
                {t.name}
                <LinkPending />
              </Link>
            ),
          },
          { key: "title", header: "Job title", cell: (t) => t.jobTitle ?? <Empty /> },
          { key: "class", header: "Class teacher of", cell: (t) => t.classTeacherOf ?? <Empty /> },
          {
            key: "status",
            header: "Status",
            type: "status",
            cell: () => <Badge role={STATUS_ROLE.active}>Active</Badge>,
          },
          {
            key: "off",
            header: "Days off this year",
            type: "numeric",
            cell: (t) => (t.daysOff === null ? <Empty /> : daysText(t.daysOff)),
          },
        ]}
      />
      {candidates && (
        <Dialog title="Add teacher" closeHref={here} closeButton={false}>
          <DialogForm action={addTeacherAction.bind(null, one.id)} submit="Add teacher" closeHref={here}>
            <AddTeacherFields {...candidates} />
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
