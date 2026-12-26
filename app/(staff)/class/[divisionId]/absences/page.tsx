import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { Recheck } from "@/components/Recheck";
import { RecordAbsence } from "@/components/teachers/absences";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { parentAddresses } from "@/lib/db/email";
import { absencesOn } from "@/lib/db/teachers/absences";
import { classPage } from "@/lib/db/teachers/class";
import { classAccess } from "@/lib/db/teachers/classes";
import { emailOn } from "@/lib/email/mailer";
import { formatDay } from "@/lib/format";

export const metadata = { title: "Absences" };

/** "8:20", UAE time. */
const timeOf = (at: Date) =>
  at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dubai" }).replace(/^0/, "");

/** A mail goes out once the save has answered, so for a moment it has no row yet. */
const onItsWay = (recordedAt: Date) => Date.now() - recordedAt.getTime() < 60_000;

/** T9: the children of the class away today, and what became of telling their parents. */
export default async function AbsencesPage({
  params,
  searchParams,
}: {
  params: Promise<{ divisionId: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ divisionId }, { dialog }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (!z.uuid().safeParse(divisionId).success) notFound();
  const day = today();
  const access = await classAccess(user, divisionId, day);
  if (!access) notFound();
  const [c, rows] = await Promise.all([classPage(divisionId), absencesOn(divisionId, access.institutionId, day)]);
  if (!c) notFound();
  const addresses = await parentAddresses(rows.map((r) => r.enrolmentId));
  const on = emailOn();
  const here = `/class/${divisionId}/absences`;

  const told = (r: (typeof rows)[number]) => {
    // first what was sent: leave asked for afterwards does not undo it
    if (r.mail) return r.mail.failed ? "Email failed" : `Emailed at ${timeOf(r.mail.at)}`;
    if (r.approved) return <Empty />;
    if (r.asked) return "No email: a request is waiting";
    if (!addresses.has(r.enrolmentId)) return "No email on file";
    if (!on) return "Email is not set up";
    if (!onItsWay(r.recordedAt)) return "Not emailed";
    return (
      <>
        Emailing the parent
        <Recheck />
      </>
    );
  };

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader
        title="Absences"
        breadcrumb={[{ label: c.label, href: `/class/${divisionId}` }, { label: "Absences" }]}
        meta={
          <MetaList>
            {c.label}
            {formatDay(day)}
          </MetaList>
        }
        actions={
          <Link href={`${here}?dialog=record`} scroll={false} prefetch={false} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Record absence
            <LinkPending />
          </Link>
        }
      />
      <Table
        label="Absences today"
        testId="class-absences"
        rows={rows}
        rowId={(r) => r.id}
        empty={<EmptyState>Nobody is recorded as away today.</EmptyState>}
        columns={[
          {
            key: "student",
            header: "Student",
            cell: (r) => (
              <Link href={`/class/${divisionId}/students/${r.enrolmentId}`} prefetch={false} className={ROW_LINK}>
                {r.name}
                <LinkPending />
              </Link>
            ),
          },
          { key: "day", header: "Day", phone: "line", cell: (r) => (r.half ? "Half day" : "Full day") },
          { key: "reason", header: "Reason", phone: "line", cell: (r) => r.reason ?? "Not told" },
          {
            key: "leave",
            header: "Leave",
            type: "status",
            cell: (r) => (
              <Badge role={r.approved ? "success" : r.asked ? "warning" : "danger"}>
                {r.approved ? "Approved" : r.asked ? "Asked, to answer" : "None"}
              </Badge>
            ),
          },
          { key: "parent", header: "Parent", cell: told },
        ]}
      />
      {dialog === "record" && (
        <RecordAbsence divisionId={divisionId} students={c.students} today={day} closeHref={here} />
      )}
    </Page>
  );
}
