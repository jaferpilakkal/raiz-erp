"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { Table, type Column } from "@/components/ui/table";
import { closeDayAction } from "@/lib/actions/books";
import { differenceText, type Mode } from "@/lib/books/day";
import { filsFrom } from "@/lib/books/money";
import type { DayDocument, DayPage } from "@/lib/db/books/day";
import { formatDate, formatFils } from "@/lib/format";

/** Why a mode has nothing to hand over. */
const CHECKED: Partial<Record<Mode, string>> = {
  nomod: "Nothing to count: checked when settled",
  cheque: "Nothing to count: checked when it clears",
};
const NAME = { fee: "", refund: "Refund ", fee_cancel: "Cancelled " };
const documentName = (d: { kind: DayDocument["kind"]; no: string }) => `${NAME[d.kind]}${d.no}`;

const Difference = ({ fils }: { fils: number | null }) =>
  fils === null ? null : <Badge role={fils ? "warning" : "success"}>{differenceText(fils)}</Badge>;

/**
 * The day's three parts (A4). While the day is open they are one form, whose counts and ticks live on the page until
 * Close; the browser points at whatever is not counted or ticked yet. A count sent to the super admin fills it in. A
 * closed day shows the same, read-only.
 */
export function DayForm({
  institutionId,
  page,
  modes,
  here,
  differs,
}: {
  institutionId: string;
  page: DayPage;
  modes: Record<Mode, string>;
  /** This page's address, for the links that open a dialog over it. */
  here: string;
  /** Whether the user closes a day whose cash does not match, or sends its count to the super admin. */
  differs: boolean;
}) {
  const open = !page.closed;
  const sent = page.count?.input;
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries([
      ...Object.entries(sent?.box ?? {}).map(([id, b]) => [`box.${id}.counted`, formatFils(b.counted)]),
      ...Object.entries(sent?.handed ?? {}).flatMap(([id, by]) =>
        Object.entries(by).map(([mode, fils]) => [`handed.${id}.${mode}`, formatFils(fils!)]),
      ),
    ]),
  );
  const amount = (name: string, label: string, required: boolean) => (
    <Input
      name={name}
      value={typed[name] ?? ""}
      onChange={(e) => setTyped((old) => ({ ...old, [name]: e.target.value }))}
      required={required}
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      className="max-w-40 tabular-nums"
    />
  );
  const less = (counted: number | null, should: number) => (counted === null ? null : counted - should);

  const differenceOf = (b: DayPage["boxes"][number]) =>
    less(open ? filsFrom(typed[`box.${b.id}.counted`] ?? "") : b.counted, b.shouldHold);
  const boxes = page.boxes.map((b) => {
    const name = `box.${b.id}.counted`;
    const difference = differenceOf(b);
    return (
      <div key={b.id} className="grid max-w-xl gap-4" data-testid="box">
        <Table
          label={b.name}
          caption={b.name}
          hideHeader
          columns={[
            { key: "label", header: "What", cell: (r) => r.label },
            { key: "fils", header: "Amount", type: "fils", cell: (r) => r.fils },
          ]}
          rows={b.rows.map((r, i) => ({ ...r, id: String(i) }))}
          rowId={(r) => r.id}
          totals={{ label: "The box should hold", fils: <Money value={b.shouldHold} bare fils /> }}
          empty={null}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          {open ? (
            <Field label="Cash counted (AED)" required>
              {amount(name, `Cash counted in ${b.name} (AED)`, true)}
            </Field>
          ) : (
            <Fact label="Cash counted">
              <Money value={b.counted} bare fils />
            </Fact>
          )}
          <Fact label="Difference">
            <output data-testid="difference">
              <Difference fils={difference} />
            </output>
          </Fact>
          {open && <input type="hidden" name={`box.${b.id}.shown`} value={b.shouldHold} />}
          {open && !!difference && (
            <Field label="Reason" required className="sm:col-span-2">
              <Input name={`box.${b.id}.reason`} defaultValue={sent?.box[b.id]?.reason} required maxLength={300} />
            </Field>
          )}
          {b.reason && <Fact label="Reason">{b.reason}</Fact>}
        </div>
      </div>
    );
  });

  const collectors: Column<DayPage["collectors"][number]>[] = [
    { key: "collector", header: "Collector", cell: (c) => c.collector },
    { key: "mode", header: "Mode", phone: "line", cell: (c) => modes[c.mode] },
    { key: "receipts", header: "Receipts", type: "fils", cell: (c) => c.fils },
    {
      key: "handed",
      header: "Handed over",
      type: "fils",
      cell: (c) =>
        !c.counted ? (
          {
            span: 2,
            content: (
              <span className="text-muted-foreground">
                {CHECKED[c.mode] ?? "Nothing to count: checked at the bank match"}
              </span>
            ),
          }
        ) : open ? (
          <div className="flex justify-end">
            {amount(
              `handed.${c.collectorId}.${c.mode}`,
              c.mode === "pos"
                ? `The card machine's day total, ${c.collector} (AED)`
                : `Cash handed over by ${c.collector} (AED)`,
              false,
            )}
          </div>
        ) : (
          c.handed
        ),
    },
    {
      key: "difference",
      header: "Difference",
      type: "status",
      cell: (c) => (
        <Difference fils={less(open ? filsFrom(typed[`handed.${c.collectorId}.${c.mode}`] ?? "") : c.handed, c.fils)} />
      ),
    },
  ];

  const dialog = (more: string, text: string, label: string) => (
    <Link
      href={`${here}&${more}`}
      scroll={false}
      prefetch={false}
      aria-label={label}
      className={buttonVariants({ variant: "secondary", size: "sm" })}
    >
      {text}
    </Link>
  );
  const documents: Column<DayDocument>[] = [
    {
      key: "tick",
      header: "Checked",
      cell: (d) =>
        open ? (
          <Checkbox
            name={`tick.${d.id}`}
            defaultChecked={!!sent?.tick[d.id]}
            required={!d.flag}
            aria-label={`${documentName(d)} is right`}
          />
        ) : d.flag ? null : (
          "Yes"
        ),
    },
    { key: "document", header: "Document", cell: (d) => <span className="whitespace-nowrap">{documentName(d)}</span> },
    { key: "student", header: "Student", phone: "line", cell: (d) => d.student },
    { key: "collector", header: "Collector", phone: "line", cell: (d) => d.collector },
    { key: "mode", header: "Mode", phone: "line", cell: (d) => modes[d.mode] },
    {
      key: "account",
      header: "Account",
      cell: (d) =>
        open && d.unplaced
          ? dialog(`choose=${d.unplaced}`, "Choose account", `Choose the account of ${documentName(d)}`)
          : d.places.join(", "),
    },
    { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (d) => d.fils },
    {
      key: "flag",
      header: "Flag",
      cell: (d) =>
        d.flag ? (
          <div className="flex items-center gap-2">
            <Badge role={d.flag.settledNote ? "neutral" : "warning"}>
              {d.flag.settledNote ? "Settled" : "Flagged"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {d.flag.settledNote ? `${d.flag.note}: ${d.flag.settledNote}` : d.flag.note}
            </span>
            {!d.flag.settledNote && dialog(`settle=${d.flag.id}`, "Settle", `Settle the flag on ${documentName(d)}`)}
          </div>
        ) : (
          open && dialog(`flag=${d.id}`, "Flag", `Flag ${documentName(d)}`)
        ),
    },
  ];
  const count = (kind: DayDocument["kind"], one: string, many: string) => {
    const of = page.documents.filter((d) => d.kind === kind);
    const fils = Math.abs(of.reduce((sum, d) => sum + d.fils, 0));
    return of.length ? `${of.length} ${of.length === 1 ? one : many}, ${formatFils(fils)}` : null;
  };

  const parts = (
    <>
      <Section title="Cash">
        <div className="grid gap-8">{boxes}</div>
      </Section>
      <Section title="Collectors">
        <Table
          label="Collectors"
          testId="collectors"
          columns={collectors}
          rows={page.collectors}
          rowId={(c) => c.key}
          empty={<EmptyState>No payments that day.</EmptyState>}
        />
      </Section>
      <Section title="Payments, refunds and cancelled receipts">
        <div className="grid gap-2">
          <MetaList>
            {count("fee", "payment", "payments")}
            {count("refund", "refund", "refunds")}
            {count("fee_cancel", "cancelled receipt", "cancelled receipts")}
          </MetaList>
          <Table
            label="Payments, refunds and cancelled receipts"
            testId="day-documents"
            columns={documents}
            rows={page.documents}
            rowId={(d) => d.id}
            empty={<EmptyState>No payment, refund or cancelled receipt that day.</EmptyState>}
          />
        </div>
      </Section>
    </>
  );
  if (!open) return <div className="grid gap-8">{parts}</div>;
  return (
    <ActionForm
      submit={!differs && page.boxes.some(differenceOf) ? "Send to super admin" : `Close ${formatDate(page.day)}`}
      primary
      keeps
      action={closeDayAction.bind(null, institutionId)}
      className="grid justify-items-start gap-8 [&>*]:max-w-full"
    >
      <input type="hidden" name="day" value={page.day} />
      <div className="grid w-full gap-8">{parts}</div>
    </ActionForm>
  );
}

/** A figure Raiz works out or keeps, shown in a field's place. */
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid content-start gap-1 text-sm">
    <span className="font-semibold">{label}</span>
    <div className="flex min-h-9 items-center">{children}</div>
  </div>
);
