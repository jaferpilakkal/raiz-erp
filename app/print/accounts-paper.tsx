/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";
import { SHOWS, type shown } from "@/lib/books/sheet";
import { formatDateTime } from "@/lib/format";

/** An A4 page of the books: whose it is, what of, whether its time is closed, and when it was printed. */
export function Paper({
  logo,
  institution,
  title,
  closed,
  closedBy,
  children,
}: {
  logo: string | null;
  institution: string;
  title: string;
  closed: boolean;
  closedBy?: { name: string; at: Date } | null;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto grid w-full max-w-4xl gap-3 bg-card p-8 text-xs [--step-sm-lh:1rem] print:max-w-none print:p-0 print:[zoom:0.9]">
      <style>{"@page { size: A4; margin: 12mm; } @media print { body { background: var(--card); } }"}</style>
      <div className="flex items-end justify-between gap-4 border-b-2 border-primary pb-2">
        <div>
          <h1 className="text-lg font-semibold text-brand-deep">{title}</h1>
          <p className="text-sm">{institution}</p>
        </div>
        <div className="flex items-end gap-4">
          <p className="text-right">
            {closed ? "Closed" : "Open"}
            <br />
            Amounts in AED
          </p>
          {logo && <img src={logo} alt="" className="h-8 w-auto" />}
        </div>
      </div>
      {children}
      <p className="flex justify-between gap-4 pt-1 text-muted-foreground">
        <span>{closedBy && `Closed by ${closedBy.name}, ${formatDateTime(closedBy.at)}`}</span>
        <span>Printed {formatDateTime(new Date())}</span>
      </p>
    </main>
  );
}

/** A table on paper: words on the left, and from the column `right` on figures on the right. Its head repeats on each page. */
export function PaperTable({
  title,
  head,
  right,
  rows,
  strong = 0,
  total,
}: {
  title?: string;
  head?: string[];
  right: number;
  rows: ReactNode[][];
  /** How many of the last rows are sums of those above them. */
  strong?: number;
  total?: ReactNode[];
}) {
  const at = (i: number) => (i >= right ? "pr-0 pl-3 text-right tabular-nums" : "pr-3 pl-0");
  return (
    <section>
      {title && <h2 className="break-after-avoid pb-0.5 text-sm font-semibold text-primary">{title}</h2>}
      <table className="w-full border-collapse">
        {head && (
          <thead>
            <tr className="border-b border-primary text-left align-bottom text-muted-foreground">
              {head.map((h, i) => (
                <th key={i} className={`font-normal whitespace-normal ${at(i)}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, n) => (
            <tr
              key={n}
              className={`break-inside-avoid border-b align-top ${n >= rows.length - strong ? "font-semibold" : ""}`}
            >
              {r.map((c, i) => (
                <td key={i} className={`py-0.5 ${at(i)}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
          {total && (
            <tr className="break-inside-avoid border-b-2 border-primary font-semibold text-brand-deep">
              {total.map((c, i) => (
                <td key={i} className={`py-0.5 ${at(i)}`}>
                  {c}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

/** A list of a day's transactions on paper: the columns of the screen, and its total. */
export function PaperTransactions({ list, title }: { list: ReturnType<typeof shown>; title?: string }) {
  return (
    <PaperTable
      title={title}
      head={["Type", "Reference", "Particulars", "Mode", ...list.columns.map((c) => SHOWS[c])]}
      right={4}
      rows={list.rows.map((t) => [
        <span key="type" className="whitespace-nowrap">
          {t.type}
        </span>,
        t.reference,
        <span key="particulars">
          {t.particulars}
          {t.more && <span className="text-muted-foreground">, {t.more}</span>}
        </span>,
        t.mode,
        ...list.columns.map((c) => t[c] !== null && <Money key={c} value={t[c]} bare fils />),
      ])}
      total={["Total", "", "", "", ...list.columns.map((c) => <Money key={c} value={list.totals[c]} bare fils />)]}
    />
  );
}
