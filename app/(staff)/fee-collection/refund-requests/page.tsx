import Link from "next/link";
import { notFound } from "next/navigation";
import { Dialog } from "@/components/Dialog";
import { DeclineRequestForm, RefundForm } from "@/components/MoneyBack";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { InstitutionName } from "@/components/ui/institution-name";
import { requireUser } from "@/lib/auth";
import { institutionsFor } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { refundRequests, type RefundRequestRow } from "@/lib/db/refund-requests";
import { REFUND_MODES } from "@/lib/documents/receipt";
import { formatClass } from "@/lib/format";

const BACK = "/fee-collection/refund-requests";

/**
 * Fee collection › Refund requests (the owner, 8 Dec 2026): what the officers asked to be paid back, for whoever may
 * refund. Waiting ones first with Approve (the refund's date, method and reference) and Decline (a reason), then
 * what was decided in the last 30 days. 404 for who may not refund.
 */
export default async function RefundRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ approve?: string | string[]; decline?: string | string[] }>;
}) {
  const user = await requireUser();
  const rows = await refundRequests(user);
  if (!rows) notFound();
  const { approve, decline } = await searchParams;
  const waiting = (id: unknown) =>
    typeof id === "string" ? rows.find((r) => r.id === id && r.status === "pending") : undefined;
  const approving = waiting(approve);
  const declining = waiting(decline);
  const mine = institutionsFor(user, "fee.refund");
  const columns: Column<RefundRequestRow>[] = [
    {
      key: "asked",
      header: "Requested",
      phone: "pair",
      cell: (r) => (
        <>
          <DateText value={r.requestedAt} />
          <span className="block text-xs text-muted-foreground">{r.requestedBy}</span>
        </>
      ),
    },
    {
      key: "student",
      header: "Student",
      phone: "title",
      cell: (r) => (
        <div className="max-w-[16rem] [&_ul]:flex-nowrap">
          <Link href={`/fee-collection/${r.enrolmentId}`} prefetch={false} className={`block ${ROW_LINK}`}>
            {r.studentName}
          </Link>
          <MetaList>
            {r.admissionNo}
            {formatClass(r.grade)}
          </MetaList>
          {r.left && (
            <span className="block text-xs text-status-warning-text" data-testid="request-left">
              Withdrawn on <DateText value={r.left.on} />, <Money value={r.left.dueBack} /> due back now
            </span>
          )}
        </div>
      ),
    },
    // only for who decides in more than one institution
    ...(mine === null || mine.length > 1
      ? [
          {
            key: "institution",
            header: "Institution",
            phone: "line" as const,
            cell: (r) => <InstitutionName name={r.institution} />,
          } as Column<RefundRequestRow>,
        ]
      : []),
    {
      key: "term",
      header: "Term",
      phone: "line",
      cell: (r) => <span className="whitespace-nowrap">Term {r.term}</span>,
    },
    { key: "amount", header: "Amount", phone: "end", type: "money", cell: (r) => r.amount },
    { key: "reason", header: "Reason", cell: (r) => <span className="block max-w-xs">{r.reason}</span> },
    {
      key: "state",
      header: "Decision",
      phone: "actions",
      cell: (r) =>
        r.status === "pending" ? (
          <span className="flex flex-wrap gap-2">
            <Link
              href={`${BACK}?approve=${r.id}`}
              prefetch={false}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              data-testid="approve-request"
            >
              Approve
            </Link>
            <Link
              href={`${BACK}?decline=${r.id}`}
              prefetch={false}
              className={buttonVariants({ variant: "ghost-danger", size: "sm" })}
              data-testid="decline-request"
            >
              Decline
            </Link>
          </span>
        ) : (
          <div className="max-w-xs">
            {r.status === "approved" ? <Badge role="success">Approved</Badge> : <Badge role="neutral">Declined</Badge>}
            <span className="block text-xs text-muted-foreground">
              {r.status === "approved" ? `Credit note ${r.creditNoteNo}` : r.declineReason}
            </span>
            <span className="block text-xs text-muted-foreground">
              {r.decidedBy}, <DateText value={r.decidedAt} />
            </span>
          </div>
        ),
    },
  ];
  return (
    <Page template="list" className="grid gap-4">
      <PageHeader title="Refund requests" count={rows.filter((r) => r.status === "pending").length} />
      <ScrollBox className="min-w-0 overflow-x-auto">
        <Table
          label="Refund requests"
          testId="refund-requests"
          phone="cards"
          columns={columns}
          rows={rows}
          rowId={(r) => r.id}
          person={(r) => r.studentName}
          rowTestId={() => "refund-request"}
          empty={<EmptyState centered>No refund is waiting, and none was decided in the last 30 days.</EmptyState>}
        />
      </ScrollBox>
      {approving && (
        <Dialog
          title={`Refund for ${approving.studentName}, Term ${approving.term}`}
          closeHref={BACK}
          closeButton={false}
        >
          <div className="mb-3 text-sm" data-testid="request-facts">
            <MetaList>
              <Money value={approving.amount} />
              {`Asked by ${approving.requestedBy}`}
            </MetaList>
            <p className="mt-1 text-muted-foreground">{approving.reason}</p>
          </div>
          <RefundForm
            kind="approve"
            requestId={approving.id}
            enrolmentId={approving.enrolmentId}
            term={approving.term}
            overpaid={approving.amount}
            today={today()}
            modes={REFUND_MODES}
            closeHref={BACK}
          />
        </Dialog>
      )}
      {declining && (
        <Dialog
          title={`Decline the refund for ${declining.studentName}, Term ${declining.term}`}
          closeHref={BACK}
          closeButton={false}
        >
          <div className="mb-3 text-sm" data-testid="request-facts">
            <MetaList>
              <Money value={declining.amount} />
              {`Asked by ${declining.requestedBy}`}
            </MetaList>
            <p className="mt-1 text-muted-foreground">{declining.reason}</p>
          </div>
          <DeclineRequestForm requestId={declining.id} closeHref={BACK} />
        </Dialog>
      )}
    </Page>
  );
}
