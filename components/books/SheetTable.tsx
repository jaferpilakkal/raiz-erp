import { Money } from "@/components/ui/money";
import { Table } from "@/components/ui/table";
import { total, type Cols, type Sheet } from "@/lib/books/sheet";
import { formatFils } from "@/lib/format";

/** What came in or went out, with its sign. */
export const Signed = ({ value }: { value: number }) => (
  <span className="whitespace-nowrap tabular-nums">
    {value > 0 ? "+" : value < 0 ? "−" : ""}
    {formatFils(Math.abs(value))}
  </span>
);
/** The last line of a table that comes to something. */
export const Closing = ({ children }: { children: React.ReactNode }) => (
  <span className="text-base text-brand-deep">{children}</span>
);

/** The sheet of a time: opening balance, what moved, closing balance, by where the money is. */
export function SheetTable({ title, sheet }: { title: string; sheet: Sheet }) {
  const rows: { name: string; cols: Cols; balance?: true }[] = [
    { name: "Opening balance", cols: sheet.opening, balance: true },
    { name: "Income", cols: sheet.rows.income },
    { name: "Expenses", cols: sheet.rows.expenses },
    { name: "Other transactions", cols: sheet.rows.other },
    { name: "Transfers", cols: sheet.rows.transfers },
  ];
  const cell = (r: (typeof rows)[number], fils: number) =>
    r.balance ? <Money value={fils} bare fils /> : <Signed value={fils} />;
  const closing = (fils: number) => (
    <Closing>
      <Money value={fils} bare fils />
    </Closing>
  );
  return (
    <Table
      label={title}
      caption="Amounts in AED"
      rows={rows}
      rowId={(r) => r.name}
      empty={null}
      columns={[
        { key: "row", header: "", phone: "title", cell: (r) => <span className="font-semibold">{r.name}</span> },
        { key: "cash", header: "Cash", type: "numeric", cell: (r) => cell(r, r.cols[0]) },
        { key: "bank", header: "Bank", type: "numeric", cell: (r) => cell(r, r.cols[1]) },
        { key: "pending", header: "Pending settlement", type: "numeric", cell: (r) => cell(r, r.cols[2]) },
        {
          key: "total",
          header: "Total",
          type: "numeric",
          shaded: true,
          phone: "end",
          cell: (r) => <span className="font-semibold">{cell(r, total(r.cols))}</span>,
        },
      ]}
      totals={{
        row: <Closing>Closing balance</Closing>,
        cash: closing(sheet.closing[0]),
        bank: closing(sheet.closing[1]),
        pending: closing(sheet.closing[2]),
        total: closing(total(sheet.closing)),
      }}
    />
  );
}
