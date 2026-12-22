import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { RejectRequest } from "@/components/teachers/RejectRequest";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { answerRequestAction } from "@/lib/actions/leave-requests";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { leaveRequests, type LeaveRequestRow } from "@/lib/db/teachers/requests";
import { daysText } from "@/lib/hr/days";

const HERE = "/leave-requests";
const OUTCOME = {
  approved: { role: "success", label: "Approved" },
  rejected: { role: "danger", label: "Rejected" },
  closed: { role: "neutral", label: "Closed" },
  taken_back: { role: "neutral", label: "Taken back" },
} as const;

const Answer = ({ r, className }: { r: LeaveRequestRow; className: string }) => (
  <div className={`flex items-center gap-2 ${className}`}>
    <ActionForm action={answerRequestAction.bind(null, r.id, "approve")} submit="Approve" primary />
    <Link
      href={`${HERE}?reject=${r.id}`}
      scroll={false}
      prefetch={false}
      className={buttonVariants({ variant: "secondary" })}
      aria-label={`Reject the request of ${r.name}`}
    >
      Reject
      <LinkPending />
    </Link>
  </div>
);

/** T8, Leave requests: the parents' requests for the classes the reader has today. */
export default async function LeaveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[]; reject?: string | string[] }>;
}) {
  const user = await requireUser();
  const [sp, { classes, waiting, answered }] = await Promise.all([searchParams, leaveRequests(user, today())]);
  if (!classes.length && !may(user, "class.cover")) notFound();
  const done = sp.tab === "answered";
  const rejecting = done ? undefined : waiting.find((r) => r.id === sp.reject);

  const columns: Column<LeaveRequestRow>[] = [
    { key: "name", header: "Student", cell: (r) => <strong>{r.name}</strong> },
    ...(classes.length > 1 ? [{ key: "class", header: "Class", cell: (r: LeaveRequestRow) => r.label }] : []),
    {
      key: "dates",
      header: "Dates",
      type: "date",
      cell: (r) => (
        <>
          <DateText value={r.from} />
          {r.to !== r.from && (
            <>
              {" to "}
              <DateText value={r.to} />
            </>
          )}
        </>
      ),
    },
    { key: "days", header: "School days", type: "numeric", cell: (r) => daysText(r.days) },
    {
      key: "reason",
      header: "Reason",
      cell: (r) => (
        <>
          {r.reason}
          {r.fileName && (
            <>
              {" "}
              <a
                href={`/api/teacher-files/leave-request/${r.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                {r.fileName}
              </a>
            </>
          )}
        </>
      ),
    },
    done
      ? {
          key: "answer",
          header: "Answer",
          type: "status",
          cell: (r) => (
            <div className="grid justify-items-start gap-1">
              <Badge role={OUTCOME[r.outcome!].role}>{OUTCOME[r.outcome!].label}</Badge>
              {r.answerReason && <span className="text-muted-foreground">{r.answerReason}</span>}
            </div>
          ),
        }
      : {
          key: "answer",
          header: "",
          type: "actions",
          cell: (r) => <Answer r={r} className="justify-end max-sm:hidden" />,
        },
  ];

  return (
    <Page template="list">
      <PageHeader
        title="Leave requests"
        count={waiting.length}
        meta={classes.length ? <MetaList>{classes.map((c) => c.label).join(", ")}</MetaList> : undefined}
      />
      <Tabs
        label="Leave requests"
        items={[
          { href: HERE, label: "To answer", current: !done },
          { href: `${HERE}?tab=answered`, label: "Answered", current: done },
        ]}
      />
      <Table
        label={done ? "Answered requests" : "Requests to answer"}
        testId="leave-requests"
        rows={done ? answered : waiting}
        rowId={(r) => r.id}
        columns={columns}
        // on a phone the last column is out of sight, so the two answers stand under their request
        rowAfter={
          done
            ? undefined
            : (r) => (
                <tr className="border-b border-border sm:hidden">
                  <td colSpan={columns.length} className="px-3 py-2">
                    <Answer r={r} className="" />
                  </td>
                </tr>
              )
        }
        empty={
          <EmptyState centered>
            {done
              ? "No request has been answered yet."
              : "No leave request is waiting. Parents will send them from their own login, which comes with the Parents portal."}
          </EmptyState>
        }
      />
      {rejecting && <RejectRequest requestId={rejecting.id} name={rejecting.name} closeHref={HERE} />}
    </Page>
  );
}
