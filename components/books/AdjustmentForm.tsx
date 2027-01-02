"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { addAdjustmentAction } from "@/lib/actions/books";
import type { Option } from "@/lib/books/forms";
import { filsFrom } from "@/lib/books/money";

type Row = { n: number; place: string; to: string; from: string };
const blank = (n: number): Row => ({ n, place: "", to: "", from: "" });

/** As EntryForm's: what was typed and not saved is found again after going back to Add. */
const drafts = new Map<string, { rows: Row[]; date: string; note: string }>();

/** An adjustment entry (A2, the super admin's): two or more accounts, saved only when both sides are equal. */
export function AdjustmentForm({
  draft,
  institutionId,
  today,
  accounts,
  items,
}: {
  /** Whose typed answers these are: one login, one institution. */
  draft: string;
  institutionId: string;
  today: string;
  accounts: Option[];
  items: Option[];
}) {
  const [rows, setRows] = useState(() => drafts.get(draft)?.rows ?? [blank(0), blank(1)]);
  const [date, setDate] = useState(() => drafts.get(draft)?.date ?? today);
  const [note, setNote] = useState(() => drafts.get(draft)?.note ?? "");
  useEffect(() => {
    const typed = note || date !== today || rows.some((r) => r.place || r.to || r.from);
    if (typed) drafts.set(draft, { rows, date, note });
    else drafts.delete(draft);
  }, [draft, rows, date, note, today]);
  const clear = () => {
    setRows([blank(0), blank(1)]);
    setDate(today);
    setNote("");
  };
  const set = (n: number, change: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.n === n ? { ...r, ...change } : r)));
  const sum = (side: "to" | "from") => rows.reduce((s, r) => s + (filsFrom(r[side]) ?? 0), 0);
  const [to, from] = [sum("to"), sum("from")];
  const amount = (r: Row, i: number, side: "to" | "from") => (
    <Input
      name={`row.${r.n}.${side}`}
      value={r[side]}
      onChange={(e) => set(r.n, { [side]: e.target.value })}
      disabled={!!r[side === "to" ? "from" : "to"]}
      inputMode="decimal"
      autoComplete="off"
      aria-label={`Row ${i + 1}, ${side === "to" ? "debit" : "credit"}`}
      className="w-32 text-right tabular-nums"
    />
  );
  return (
    <ActionForm
      action={async (prev, data) => {
        const r = await addAdjustmentAction(institutionId, prev, data);
        if (r.ok) {
          drafts.delete(draft); // here too: a form already left runs no effect
          clear();
        }
        return r;
      }}
      keeps
      submit="Save"
      primary
      after={
        <Button type="button" variant="secondary" onClick={clear}>
          Cancel
        </Button>
      }
    >
      <div className="grid w-full gap-4">
        <Field label="Date" required className="max-w-60">
          <DateField name="date" value={date} onChange={(e) => setDate(e.target.value)} max={today} required />
        </Field>
        <Table
          label="Accounts"
          rows={rows.map((r, i) => ({ ...r, i }))}
          rowId={(r) => String(r.n)}
          empty={null}
          columns={[
            {
              key: "place",
              header: "Account",
              cell: (r) => (
                <Select
                  name={`row.${r.n}.place`}
                  value={r.place}
                  onChange={(e) => set(r.n, { place: e.target.value })}
                  aria-label={`Row ${r.i + 1}, account`}
                  required
                  className="my-1 min-w-48"
                >
                  <option value="">Choose</option>
                  <optgroup label="Accounts">
                    {accounts.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                  {items.length > 0 && (
                    <optgroup label="Still open">
                      {items.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              ),
            },
            { key: "to", header: "Debit", type: "fils", cell: (r) => amount(r, r.i, "to") },
            { key: "from", header: "Credit", type: "fils", cell: (r) => amount(r, r.i, "from") },
            {
              key: "remove",
              header: "",
              cell: (r) =>
                rows.length > 2 && (
                  <Button
                    type="button"
                    variant="icon"
                    size="icon"
                    aria-label={`Remove row ${r.i + 1}`}
                    onClick={() => setRows((all) => all.filter((x) => x.n !== r.n))}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                ),
            },
          ]}
          totals={{ place: "Total", to: <Money value={to} bare fils />, from: <Money value={from} bare fils /> }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setRows((all) => [...all, blank(Math.max(...all.map((r) => r.n)) + 1)])}
          >
            <Plus aria-hidden="true" />
            Add a row
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {to !== from && "Debit and credit must be equal."}
          </p>
        </div>
        <Field label="Note" required>
          <Input name="note" value={note} onChange={(e) => setNote(e.target.value)} required maxLength={300} />
        </Field>
      </div>
    </ActionForm>
  );
}
