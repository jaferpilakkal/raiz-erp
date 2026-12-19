"use client";

import { useState, type ReactNode } from "react";
import { AddRow } from "@/components/AddRow";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { billedMonths, bitsOf, monthAt, monthName, monthOf, type FeeYear } from "@/lib/fees/terms";
import { formatYear } from "@/lib/format";
import { MAX_YEAR_MONTHS, monthsIn } from "@/lib/years";

type Year = FeeYear & { id: string; label: string; endDate: string; openOnForm: boolean };
/** What was typed or ticked in one year: the rest follows its days and the pattern it started with. */
type Typed = { label?: string; start?: string; end?: string; ticks?: Record<string, boolean>; 2?: string; 3?: string };

/**
 * The months of the typed days, which of them are billed and where Terms 2 and 3 start. A month `like` bills stays
 * ticked; one that is no longer there hands its tick to the month of its name, so moving a year by years, or adding the
 * next one, keeps the pattern (screen 10).
 */
function months(t: Typed, start: string, end: string, like?: FeeYear) {
  const n = start && end ? monthsIn({ startDate: start, endDate: end }) : 0;
  const all = n >= 1 && n <= MAX_YEAR_MONTHS ? Array.from({ length: n }, (_, b) => monthAt(b, start)) : [];
  const before = like && bitsOf(billedMonths(like.termMonths)).map((b) => monthAt(b, like.startDate));
  const was = (m: string) => before!.some((b) => b === m || (b.slice(5) === m.slice(5) && !all.includes(b)));
  const billed = all.filter((m) => t.ticks?.[m] ?? (!before || was(m)));
  const starts = (term: 2 | 3) => {
    if (billed.includes(t[term] ?? "")) return t[term]!;
    const first = like && monthAt(bitsOf(like.termMonths[term - 1])[0]!, like.startDate);
    return (first && (billed.find((m) => m === first) ?? billed.find((m) => m.slice(5) === first.slice(5)))) || "";
  };
  return { all, billed, 2: starts(2), 3: starts(3) };
}

/** An institution's years behind the switch (screen 10): their days, the months billed, the terms, the parent form. */
export function YearsFields({ label, years }: { label: string; years: Year[] }) {
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const set = (key: string, patch: Typed) => setTyped((s) => ({ ...s, [key]: { ...s[key], ...patch } }));

  const row = (key: string, year: Year | null, name: (field: string) => string, says: string) => {
    const t = typed[key] ?? {};
    const start = t.start ?? year?.startDate ?? "";
    const m = months(t, start, t.end ?? year?.endDate ?? "", year ?? years.at(-1));
    const short = (at: string) => monthName(monthOf(at, start), start, true);
    const term = (n: 2 | 3) => (
      <Select
        size="sm"
        name={name(`term${n}`)}
        aria-label={`Term ${n} starts${says}`}
        value={m[n]}
        onChange={(e) => set(key, { [n]: e.target.value })}
      >
        <option value="">Choose</option>
        {m.billed.map((at) => (
          <option key={at} value={at}>
            1 {short(at)}
          </option>
        ))}
      </Select>
    );
    const cells: Record<"year" | "first" | "last" | "terms" | "form", ReactNode> = {
      year: (
        <Input
          name={name("label")}
          className="min-w-32"
          value={t.label ?? year?.label ?? ""}
          onChange={(e) => set(key, { label: e.target.value })}
          placeholder="2028-2029"
          aria-label={year ? "Year" : "New year"}
          required={!!year}
        />
      ),
      first: (
        <DateField
          name={name("startDate")}
          value={start}
          onChange={(e) => set(key, { start: e.target.value })}
          aria-label={year ? "First day" : "New year's first day"}
          required={!!year}
        />
      ),
      last: (
        <DateField
          name={name("endDate")}
          value={t.end ?? year?.endDate ?? ""}
          onChange={(e) => set(key, { end: e.target.value })}
          aria-label={year ? "Last day" : "New year's last day"}
          required={!!year}
        />
      ),
      terms: (
        <span className="flex items-center gap-2 whitespace-nowrap">
          {m.billed[0] && `1 ${short(m.billed[0])}`}
          {term(2)}
          {term(3)}
        </span>
      ),
      form: <Checkbox name={name("open")} defaultChecked={year?.openOnForm} label="Open" />,
    };
    const ticks = m.all.length > 0 && (
      <tr className="border-b border-border">
        <td colSpan={5} className="px-3 pb-3">
          <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <legend className="sr-only">Billed months{says}</legend>
            <span aria-hidden="true" className="text-sm font-semibold">
              Billed months{says}
            </span>
            {m.all.map((at) => (
              <Checkbox
                key={at}
                label={short(at)}
                checked={m.billed.includes(at)}
                onChange={(e) => set(key, { ticks: { ...t.ticks, [at]: e.target.checked } })}
              />
            ))}
          </fieldset>
          <input type="hidden" name={name("billed")} value={m.billed.join(",")} />
        </td>
      </tr>
    );
    return { cells, ticks };
  };

  const rows = years.map((y) => ({ y, ...row(y.id, y, (f) => `${f}.${y.id}`, ` · ${formatYear(y.label)}`) }));
  const added = row("new", null, (f) => `newYear.${f}`, " · new year");
  const cell = (key: keyof typeof added.cells) => (r: (typeof rows)[number]) => r.cells[key];
  return (
    <Table
      label={label}
      rows={rows}
      rowId={({ y }) => y.id}
      empty={null}
      columns={[
        { key: "year", header: "Year", cell: cell("year") },
        { key: "first", header: "First day", cell: cell("first") },
        { key: "last", header: "Last day", cell: cell("last") },
        { key: "terms", header: "Terms start", cell: cell("terms") },
        { key: "form", header: "Parent form", cell: cell("form") },
      ]}
      rowAfter={(r) => r.ticks}
      after={
        <>
          <AddRow
            label="Add year"
            colSpan={5}
            cells={Object.entries(added.cells).map(([key, c]) => (
              <td key={key}>{c}</td>
            ))}
          />
          {added.ticks}
        </>
      }
    />
  );
}
