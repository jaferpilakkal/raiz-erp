import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { AddTeacherLeave } from "@/components/teachers/AddTeacherLeave";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { teacherLeaves } from "@/lib/db/teachers/leave";
import { MONTH_NAMES } from "@/lib/format";
import { leaveKind, leaveState } from "@/lib/teachers/labels";

/** T4, Teachers' leave: entered by the coordinator, verified by the HR that employs the teacher (H6). */
export default async function TeacherLeavePage({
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
  const here = `/teachers/leave?institution=${one.id}`;
  const enters = authorize(user, "leave.enter", { institutionId: one.id }).ok;
  const rows = await teacherLeaves(one.id, day);
  const month = `${MONTH_NAMES[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`; // T4: "From October 2027"

  return (
    <Page template="list">
      <BooksHeader
        title="Teachers' leave"
        note={`From ${month}`}
        all={all}
        one={one}
        actions={
          enters && (
            <Link href={`${here}&dialog=add`} scroll={false} prefetch={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add leave
              <LinkPending />
            </Link>
          )
        }
      />
      <Table
        label="Teachers' leave"
        testId="teacher-leaves"
        rows={rows}
        rowId={(l) => l.id}
        empty={<EmptyState centered>No leave from {month} on.</EmptyState>}
        columns={[
          { key: "name", header: "Teacher", cell: (l) => l.name },
          { key: "from", header: "From", type: "date", cell: (l) => <DateText value={l.from} /> },
          { key: "to", header: "To", type: "date", cell: (l) => <DateText value={l.to} /> },
          { key: "days", header: "Days", type: "numeric", cell: (l) => l.days },
          { key: "kind", header: "Kind", phone: "line", cell: (l) => leaveKind(l) },
          {
            key: "hr",
            header: "HR",
            type: "status",
            cell: (l) => {
              const s = leaveState(l.decision);
              return <Badge role={s.role}>{s.label}</Badge>;
            },
          },
        ]}
      />
      {sp.dialog === "add" && enters && <AddTeacherLeave institutionId={one.id} day={day} closeHref={here} />}
    </Page>
  );
}
