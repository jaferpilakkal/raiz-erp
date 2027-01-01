"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Table, type Column } from "@/components/ui/table";
import { finishMatchAction, tickLineAction } from "@/lib/actions/books";
import { monthEnd } from "@/lib/books/dates";
import { entryLabel } from "@/lib/books/kinds";
import { filsFrom } from "@/lib/books/money";
import type { MatchLine } from "@/lib/db/books/month";

/**
 * One bank account against its statement (A8). A tick is kept as it is made; the statement's figure is typed at the end
 * and kept by Finish. A finished month shows the same, read-only.
 */
export function MatchForm({
  institutionId,
  account,
  month,
  carried,
  lines,
  finished,
  addHref,
}: {
  institutionId: string;
  account: { id: string; name: string };
  month: string;
  carried: number;
  lines: MatchLine[];
  finished: { statement: number } | null;
  /** Opens "Add bank charge or interest" over the page. */
  addHref: string;
}) {
  const [typed, setTyped] = useState("");
  const [refusal, setRefusal] = useState("");
  const [, start] = useTransition();
  const [shown, tick] = useOptimistic(lines, (now, { id, on }: { id: string; on: boolean }) =>
    now.map((l) => (l.id === id ? { ...l, ticked: on } : l)),
  );
  const balance = shown.reduce((sum, l) => sum + (l.ticked ? l.fils : 0), carried);
  const minus = /^[-−]/.test(typed.trim());
  const size = filsFrom(typed.trim().replace(/^[-−]/, ""));
  const statement = finished ? finished.statement : size === null ? null : minus ? -size : size;
  const change = (id: string, on: boolean) =>
    start(async () => {
      tick({ id, on });
      const form = new FormData();
      for (const [k, v] of Object.entries({ account: account.id, month, line: id, on: on ? "yes" : "no" }))
        form.set(k, v);
      const r = await tickLineAction(institutionId, form);
      setRefusal(r.ok ? "" : r.error.message);
    });

  const columns: Column<MatchLine>[] = [
    {
      key: "tick",
      header: "On the statement",
      cell: (l) =>
        finished ? (
          "Yes"
        ) : (
          <Checkbox
            checked={l.ticked}
            onChange={(e) => change(l.id, e.target.checked)}
            aria-label={`${entryLabel(l.kind)} of ${l.date} is on the statement`}
          />
        ),
    },
    { key: "date", header: "Date", phone: "line", type: "date", cell: (l) => <DateText value={l.date} /> },
    {
      key: "what",
      header: "What",
      phone: "title",
      cell: (l) => <span className="whitespace-nowrap">{entryLabel(l.kind)}</span>,
    },
    {
      key: "details",
      header: "Details",
      phone: "line",
      cell: (l) => (
        <div className="min-w-48">
          <MetaList>{l.details}</MetaList>
        </div>
      ),
    },
    { key: "in", header: "In", type: "fils", cell: (l) => (l.fils > 0 ? l.fils : "") },
    { key: "out", header: "Out", type: "fils", cell: (l) => (l.fils < 0 ? -l.fils : "") },
  ];
  const figures = (
    <div className="grid w-full max-w-4xl gap-4 text-sm lg:grid-cols-3">
      {finished ? (
        <Fact label="Statement's closing balance">
          <Money value={finished.statement} bare fils />
        </Fact>
      ) : (
        <Field label="Statement's closing balance (AED)" required>
          <Input
            name="statement"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            required
            className="tabular-nums"
          />
        </Field>
      )}
      <Fact label="Raiz's balance of ticked lines">
        <output data-testid="ticked">
          <Money value={balance} bare fils />
        </output>
      </Fact>
      <Fact label="Difference">
        <output data-testid="difference">
          {statement !== null && (
            <Badge role={statement === balance ? "success" : "warning"}>
              <Money value={statement - balance} bare fils />
              {statement === balance && ", matched"}
            </Badge>
          )}
        </output>
      </Fact>
    </div>
  );
  // a movement of a closed day was entered later: it stands apart, to be ticked if this statement has it
  const later = finished ? [] : shown.filter((l) => l.later);
  const table = (
    <Table
      label={`${account.name}, lines of the statement`}
      testId="match-lines"
      columns={columns}
      rows={finished ? shown : shown.filter((l) => !l.later)}
      rowId={(l) => l.id}
      caption={
        <>
          Matched before <Money value={carried} bare fils />
        </>
      }
      empty={
        <EmptyState centered>Nothing in this account {finished ? "that month" : "waits to be matched"}.</EmptyState>
      }
    />
  );
  if (finished)
    return (
      <div className="grid gap-6">
        {figures}
        {table}
      </div>
    );
  return (
    <ActionForm
      submit="Finish the match"
      primary
      keeps
      action={finishMatchAction.bind(null, institutionId)}
      className="flex flex-wrap items-center gap-x-2 gap-y-6"
      after={
        <Link href={addHref} scroll={false} prefetch={false} className={buttonVariants({ variant: "secondary" })}>
          Add bank charge or interest
        </Link>
      }
    >
      <input type="hidden" name="account" value={account.id} />
      <input type="hidden" name="month" value={month} />
      {figures}
      <div className="w-full">{table}</div>
      {later.length > 0 && (
        <div className="w-full">
          <Table
            label={`${account.name}, after the month`}
            testId="match-later"
            columns={columns}
            rows={later}
            rowId={(l) => l.id}
            empty={null}
            caption={
              <>
                After <DateText value={monthEnd(month)} />
              </>
            }
          />
        </div>
      )}
      {refusal && (
        <Alert tone="danger" refusal>
          {refusal}
        </Alert>
      )}
    </ActionForm>
  );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid content-start gap-1">
    <span className="font-semibold">{label}</span>
    <div className="flex min-h-9 items-center">{children}</div>
  </div>
);
