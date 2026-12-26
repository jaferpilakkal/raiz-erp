import Link from "next/link";
import type { ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import { MatchDecision } from "@/components/fees/MatchDecision";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Table, type Column } from "@/components/ui/table";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { matchesSeveral, paymentsToMatch, studentsOwing, type ToMatch } from "@/lib/db/online";
import { formatDate, formatDateTime, formatPaid, paidAtCounter } from "@/lib/format";

const WHY: Record<NonNullable<ToMatch["why"]>, string> = {
  amount: "The amount paid is not the amount asked",
  above_pending: "Not all of it is owed now: paid or changed meanwhile",
  not_ours: "The link was not made by Raiz",
  not_ready: "No receipt could be made: check the TRN and the receipt numbers",
  twice: "A second charge on a payment already taken: check it in Nomod first",
  no_charge: "Nomod names no single charge for it: check it in Nomod first",
};

const whyWords = (r: ToMatch) =>
  r.why === "above_pending" && r.counterAt ? paidAtCounter(r.counterAt, r.paidAt) : WHY[r.why!];

const HREF = "/fee-collection/payments?tab=match";

/** P12: what was paid online and could not be placed, and the window that decides each. */
export async function ToMatchView({ user, tabs, decide }: { user: AuthUser; tabs: ReactNode; decide?: string }) {
  const rows = await paymentsToMatch(user);
  const open = rows.find((r) => r.id === decide);
  const may = (action: "fee.collect" | "fee.refund") =>
    !!open && authorize(user, action, { institutionId: open.institutionId }).ok;
  const whole = !!open && open.currency === "AED" && open.paidFils % 100 === 0;
  const students = open && whole && may("fee.collect") ? await studentsOwing(user, open.institutionId, today()) : null;
  const multi = matchesSeveral(user);

  const columns: Column<ToMatch>[] = [
    { key: "paid", header: "Paid", cell: (r) => <span className="whitespace-nowrap">{formatDateTime(r.paidAt)}</span> },
    ...(multi
      ? [
          {
            key: "inst",
            header: "Institution",
            phone: "line" as const,
            cell: (r: ToMatch) => <InstitutionName name={r.institutionName} />,
          },
        ]
      : []),
    {
      key: "amount",
      header: "Amount",
      phone: "end",
      type: "numeric",
      cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatPaid(r.paidFils, r.currency)}</span>,
    },
    {
      key: "who",
      header: "What Nomod says",
      cell: (r) =>
        r.who || r.children.length ? (
          <MetaList>
            {r.who}
            {r.children.map((child, i) => (
              <span key={i}>{child}</span>
            ))}
          </MetaList>
        ) : (
          "No name"
        ),
    },
    { key: "why", header: "Why it waits", cell: whyWords },
    {
      key: "actions",
      header: "",
      type: "actions",
      cell: (r) => (
        <Link
          href={`${HREF}&decide=${r.id}`}
          scroll={false}
          prefetch={false}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
          aria-label={`Decide the payment of ${formatPaid(r.paidFils, r.currency)}, ${formatDateTime(r.paidAt)}`}
        >
          Decide
        </Link>
      ),
    },
  ];

  return (
    <Page template="list" className="grid gap-4">
      <PageHeader title="Payments" count={rows.length} />
      {tabs}
      <ScrollBox className="min-w-0 overflow-x-auto" data-testid="to-match">
        <Table
          label="Payments to match"
          columns={columns}
          rows={rows}
          rowId={(r) => r.id}
          empty={<EmptyState centered>Nothing is waiting to be matched.</EmptyState>}
        />
      </ScrollBox>
      {open && (
        <Dialog
          title={`${formatPaid(open.paidFils, open.currency)}, paid on ${formatDate(today(open.paidAt))}`}
          closeHref={HREF}
          closeButton={false}
        >
          {!whole && <p className="text-sm">Only a payment in whole dirhams can be given to a student.</p>}
          <MatchDecision
            paymentId={open.id}
            students={students}
            asked={may("fee.collect") ? open.asked : null}
            canPayBack={may("fee.refund")}
            closeHref={HREF}
          />
        </Dialog>
      )}
    </Page>
  );
}
