import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/ui/money";
import { Table, type Column } from "@/components/ui/table";
import { isLate, total, type Waiting } from "@/lib/books/waiting";

/** Payments by name: what waits, each with its box (`tick`), and what a settlement covered. */
export function PaymentsTable({
  rows,
  counted = rows,
  totalLabel,
  today,
  tick,
  testId,
}: {
  rows: Waiting[];
  /** What the total counts, where it is not every row. */
  counted?: Waiting[];
  totalLabel: string;
  /** Marks what waits too long. */
  today?: string;
  tick?: (row: Waiting) => ReactNode;
  testId: string;
}) {
  const columns: Column<Waiting>[] = [
    ...(tick ? [{ key: "tick", header: "", phone: "select", cell: tick } as const] : []),
    {
      key: "day",
      header: "Date",
      phone: "line",
      type: "date",
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          <DateText value={r.day} />
          {r.fils < 0 ? (
            <Badge role="neutral">Refund</Badge>
          ) : (
            today && isLate(r, today) && <Badge role="danger">Late</Badge>
          )}
        </span>
      ),
    },
    {
      key: "no",
      header: "Receipt no.",
      phone: "line",
      // an amount of the opening list has no receipt and no student: its own text stands in their place
      cell: (r) => r.student && (r.key === "cheque_waiting" && r.reference ? `${r.no}, cheque ${r.reference}` : r.no),
    },
    {
      key: "student",
      header: "Student",
      phone: "title",
      cell: (r) => (
        <span className="grid">
          {r.student ?? r.no}
          {r.className && <span className="text-xs text-muted-foreground">{r.className}</span>}
        </span>
      ),
    },
    { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (r) => r.fils },
  ];
  return (
    <Table
      label="Payments"
      testId={testId}
      columns={columns}
      rows={rows}
      rowId={(r) => r.item}
      totals={{ student: totalLabel, amount: <Money value={total(counted)} bare fils /> }}
      empty={<EmptyState centered>No pending payments</EmptyState>}
    />
  );
}
