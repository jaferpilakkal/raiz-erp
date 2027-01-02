import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import type { Column } from "@/components/ui/table";
import type { AdvanceRow } from "@/lib/db/hr/salaries";
import { formatDate, formatMonth } from "@/lib/format";

/** An advance as H9 and a profile list it. */
export const ADVANCE_COLUMNS: Column<AdvanceRow>[] = [
  { key: "added", header: "Added", type: "date", cell: (a) => <DateText value={a.addedOn} /> },
  { key: "amount", header: "Amount", phone: "tile", type: "fils", cell: (a) => a.fils },
  {
    key: "over",
    header: "Deduction period",
    phone: "line",
    cell: ({ months, first }) =>
      months === 1 ? `1 month, ${formatMonth(first)}` : `${months} months, from ${formatMonth(first)}`,
  },
  {
    key: "state",
    header: "State",
    type: "status",
    cell: (a) =>
      !a.paidOn ? (
        <Badge role="warning">To pay out</Badge>
      ) : a.owed > 0 ? (
        <Badge role="neutral">{`Paid out ${formatDate(a.paidOn)}`}</Badge>
      ) : (
        <Badge role="success">Recovered</Badge>
      ),
  },
  { key: "owed", header: "Still owed", phone: "tile", type: "fils", cell: (a) => (a.paidOn ? Math.max(a.owed, 0) : 0) },
];
