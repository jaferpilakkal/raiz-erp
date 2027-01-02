"use client";

import Link from "next/link";
import { useState } from "react";
import { PrintButton } from "@/components/PrintButton";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table } from "@/components/ui/table";
import { shown, SHOWS, type Show, type Transaction } from "@/lib/books/sheet";

const ALL = "all";
const OPTIONS = [{ value: ALL, label: "All" }, ...Object.entries(SHOWS).map(([value, label]) => ({ value, label }))];

/** A list of a day's transactions as it is shown: the amount columns of the filter, and their total. */
export function TransactionsTable({
  list: { title, rows, columns, totals },
  entries,
}: {
  list: ReturnType<typeof shown>;
  /** Entries on the shown day's month, where a settlement's line opens it. */
  entries?: string;
}) {
  return (
    <Table
      label={title}
      testId="transactions"
      caption="Amounts in AED"
      rows={rows}
      rowId={(t) => t.id}
      empty={<p className="px-3 py-2 text-sm text-muted-foreground">None</p>}
      columns={[
        {
          key: "type",
          header: "Type",
          phone: "line",
          cell: (t) => <span className="whitespace-nowrap">{t.type}</span>,
        },
        {
          key: "reference",
          header: "Reference",
          phone: "line",
          cell: (t) => t.reference && <span className="whitespace-nowrap">{t.reference}</span>,
        },
        {
          key: "particulars",
          header: "Particulars",
          phone: "title",
          cell: (t) => (
            <span className="grid">
              {t.opens && entries ? (
                <Link href={`${entries}&open=${t.id}`} className={ROW_LINK}>
                  {t.particulars}
                </Link>
              ) : (
                t.particulars
              )}
              {t.more && <span className="text-xs text-muted-foreground">{t.more}</span>}
            </span>
          ),
        },
        {
          key: "mode",
          header: "Mode",
          phone: "line",
          cell: (t) => <span className="whitespace-nowrap">{t.mode}</span>,
        },
        ...columns.map((c) => ({
          key: c,
          header: SHOWS[c],
          type: "numeric" as const,
          cell: (t: Transaction) => t[c] !== null && <Money value={t[c]} bare fils />,
        })),
      ]}
      totals={{
        type: "Total",
        ...Object.fromEntries(columns.map((c) => [c, <Money key={c} value={totals[c]} bare fils />])),
      }}
    />
  );
}

/** The day's transactions with their filter, which the address keeps for a reload, and their print as it is chosen. */
export function Transactions({
  rows,
  show: first,
  print,
  entries,
}: {
  rows: Transaction[];
  show?: Show;
  print: string;
  entries: string;
}) {
  const [show, setShow] = useState(first);
  const choose = (value: string) => {
    const next = value === ALL ? undefined : (value as Show);
    setShow(next);
    const q = new URLSearchParams(location.search);
    if (next) q.set("show", next);
    else q.delete("show");
    history.replaceState(null, "", `?${q}`);
  };
  return (
    <Section
      title="Transactions"
      actions={
        <>
          <div className="max-md:hidden">
            <SegmentedControl name="show" legend="Show" value={show ?? ALL} onChange={choose} options={OPTIONS} />
          </div>
          <Select
            aria-label="Show"
            className="w-auto md:hidden"
            value={show ?? ALL}
            onChange={(e) => choose(e.target.value)}
          >
            {OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <PrintButton
            variant="secondary"
            aria-label={`Print ${shown([], show).title}`}
            href={show ? `${print}&show=${show}` : print}
          />
        </>
      }
    >
      <TransactionsTable list={shown(rows, show)} entries={entries} />
    </Section>
  );
}
