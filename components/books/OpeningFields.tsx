"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import type { Option } from "@/lib/books/forms";
import { filsFrom } from "@/lib/books/money";
import { OPENING_KINDS, type OpeningKind } from "@/lib/books/opening";

/** An account with one balance: cash, a bank, a box, VAT. `side` 1 is what the school has, -1 what it owes. */
export type OpeningAccount = { id: string; name: string; side: 1 | -1; amount: string };
export type OpeningRow = {
  kind: OpeningKind;
  who: string;
  person: string;
  what: string;
  amount: string;
  dueOn: string;
};

type Row = { key: string; name: string; side: 1 | -1; item?: OpeningRow & { n: number }; rest?: boolean };
const REST: Row = { key: "rest", name: "The rest: the school's own money", side: -1, rest: true };
const BLANK: OpeningRow = { kind: "bills", who: "", person: "", what: "", amount: "", dueOn: "" };
const KINDS = Object.entries(OPENING_KINDS) as [OpeningKind, (typeof OPENING_KINDS)[OpeningKind]][];

/** The go-live date and the opening list; the rest, the school's own money, is worked out as it is typed. */
export function OpeningFields({
  goLive,
  openingId,
  accounts,
  saved,
  people,
}: {
  goLive: string | null;
  openingId: string | null;
  accounts: OpeningAccount[];
  saved: OpeningRow[];
  /** Whom a person's row picks from: the directors and the staff. */
  people: Option[];
}) {
  const [replaces] = useState(openingId ?? ""); // kept as the list was opened, like the fields
  const [items, setItems] = useState(() => saved.map((r, n) => ({ ...r, n })));
  const [next, setNext] = useState(saved.length);
  // what is typed now, by field name: only the amounts and kinds are read from it
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries([
      ...accounts.map((a) => [`balance.${a.id}`, a.amount]),
      ...saved.flatMap((r, n) => [
        [`row.${n}.amount`, r.amount],
        [`row.${n}.kind`, r.kind],
      ]),
    ]),
  );
  const kindOf = (n: number) => (typed[`row.${n}.kind`] ?? BLANK.kind) as OpeningKind;

  const rows: Row[] = [
    ...accounts.map((a) => ({ key: `balance.${a.id}`, name: a.name, side: a.side })),
    ...items.map((r) => ({
      key: `row.${r.n}.amount`,
      name: OPENING_KINDS[kindOf(r.n)].label,
      side: OPENING_KINDS[kindOf(r.n)].side,
      item: r,
    })),
  ];
  const sum = (side: 1 | -1) =>
    rows.filter((r) => r.side === side).reduce((s, r) => s + (filsFrom(typed[r.key] ?? "") ?? 0), 0);
  const [has, owes] = [sum(1), sum(-1)];
  const total = Math.max(has, owes);

  const amount = (r: Row, side: 1 | -1) => {
    if (r.rest) return (side === 1 ? owes : has) === total && has !== owes ? Math.abs(has - owes) : "";
    if (r.side !== side) return "";
    return (
      <Input
        key={r.key}
        name={r.key}
        defaultValue={typed[r.key]}
        inputMode="decimal"
        aria-label={`${r.name}, amount`}
        required={!!r.item}
        className="w-36 text-right tabular-nums"
      />
    );
  };

  return (
    <div
      className="flex flex-col gap-4"
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement;
        if (t.name) setTyped((v) => ({ ...v, [t.name]: t.value }));
      }}
    >
      <input type="hidden" name="replaces" value={replaces} />
      {goLive ? (
        <p className="text-sm">
          Accounts starts on <DateText value={goLive} />
          <input type="hidden" name="goLive" value={goLive} />
        </p>
      ) : (
        <Field label="Accounts starts on" required className="max-w-60">
          <DateField name="goLive" required />
        </Field>
      )}
      <Table
        label="Opening balances"
        rows={[...rows, REST]}
        rowId={(r) => r.item?.n.toString() ?? r.key}
        empty={null}
        columns={[
          {
            key: "name",
            header: "Opening balance",
            cell: ({ name, item }) =>
              item ? (
                <div className="flex flex-wrap items-center gap-2 py-1">
                  <Select
                    name={`row.${item.n}.kind`}
                    defaultValue={item.kind}
                    aria-label="What it is"
                    className="w-auto"
                  >
                    {KINDS.map(([kind, k]) => (
                      <option key={kind} value={kind}>
                        {k.label}
                      </option>
                    ))}
                  </Select>
                  {OPENING_KINDS[kindOf(item.n)].who === "person" && (
                    <Select
                      name={`row.${item.n}.person`}
                      defaultValue={item.person}
                      aria-label={`${name}, who`}
                      required
                      className="w-auto"
                    >
                      <option value="">Who</option>
                      {people.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </Select>
                  )}
                  {OPENING_KINDS[kindOf(item.n)].who === "outside" && (
                    <Input
                      name={`row.${item.n}.who`}
                      defaultValue={item.who}
                      aria-label={`${name}, who`}
                      placeholder="Who"
                      required
                      className="w-44"
                    />
                  )}
                  <Input
                    name={`row.${item.n}.what`}
                    defaultValue={item.what}
                    aria-label={`${name}, what for`}
                    placeholder="What for"
                    className="w-44"
                  />
                  {(kindOf(item.n) === "bills" || kindOf(item.n) === "customers") && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      Due
                      <DateField name={`row.${item.n}.dueOn`} defaultValue={item.dueOn} />
                    </label>
                  )}
                  <Button
                    type="button"
                    variant="icon"
                    size="icon"
                    aria-label={`Remove this row: ${name}`}
                    onClick={() => setItems((all) => all.filter((r) => r.n !== item.n))}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              ) : (
                name
              ),
          },
          { key: "has", header: "Has", type: "fils", cell: (r) => amount(r, 1) },
          { key: "owes", header: "Owes", type: "fils", cell: (r) => amount(r, -1) },
        ]}
        totals={{ name: "Total", has: <Money value={total} bare fils />, owes: <Money value={total} bare fils /> }}
      />
      <div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            setItems((all) => [...all, { ...BLANK, n: next }]);
            setNext(next + 1);
          }}
        >
          <Plus aria-hidden="true" />
          Add a balance
        </Button>
      </div>
    </div>
  );
}
