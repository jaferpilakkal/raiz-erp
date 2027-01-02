import type { LucideIcon } from "lucide-react";
import { Fragment, isValidElement, type ReactNode } from "react";
import { BulkBar, SelectAll } from "@/components/SelectAll";
import { box as checkboxClass } from "@/components/ui/checkbox";
import { Empty } from "@/components/ui/empty";
import { InstitutionName } from "@/components/ui/institution-name";
import { Money } from "@/components/ui/money";
import { ScrollBox } from "@/components/ui/scroll-box";
import type { Role } from "@/components/ui/status-roles";
import { Tooltip } from "@/components/ui/tooltip";
import { initials } from "@/lib/format";

/** `money` holds whole dirhams, `fils` the books' amounts with two decimals. */
export type ColumnType = "text" | "numeric" | "money" | "fils" | "date" | "status" | "actions";

export type Column<R> = {
  key: string;
  header: string;
  /** A `Hint` beside the header, for what the column means. */
  hint?: ReactNode;
  /** A second, smaller line under the header. */
  sub?: ReactNode;
  type?: ColumnType;
  /** Shaded from header to total: the months of the current term. */
  shaded?: boolean;
  /**
   * Where the cell stands on a phone, where a row is an entry of a list (ADR-062). Left out, the first column is the
   * entry's `title`, the first status stands at the `end` of that line, actions come last and every other column is a
   * line of its own, its header left and its value right. `line`: needs no header, so it joins the line under the
   * title. `tile`: one of many short figures, its header above it, three to a row. `pill`: a status that needs no header, beside the others under
   * the entry's facts. `more`: a line of its own once the table's `tiles` is ticked. `actions`: what to do with it, last. `hidden`: what the entry's own page
   * says, or another column has said already. `select`: a box to tick, before the entry. `day`: with `day` on the table, which says it once over the day's entries.
   */
  phone?: "title" | "end" | "line" | "pair" | "tile" | "more" | "pill" | "actions" | "hidden" | "select" | "day";
  cell: (row: R) => ReactNode | CellSpan;
};

/** A cell that spans `span` columns: the columns it covers are not drawn, and a phone names it by `label`. Also accepted in `totals`. */
export type CellSpan = { span: number; content: ReactNode; label?: string };

const isSpan = (v: unknown): v is CellSpan =>
  typeof v === "object" && v !== null && !("$$typeof" in v) && "span" in v && "content" in v;

export type SelectSpec<R> = {
  form: string;
  name: (row: R) => string;
  allLabel: string;
  blocked?: (row: R) => string | null;
};

const ALIGN: Record<ColumnType, string> = {
  text: "text-left",
  numeric: "text-right",
  money: "text-right",
  fils: "text-right",
  date: "text-left whitespace-nowrap",
  status: "text-left whitespace-nowrap",
  actions: "text-right whitespace-nowrap",
};

/** A statement's sums: a group's, and the whole's between two lines. */
const SUM = {
  none: "",
  group: "h-9 font-semibold",
  report: "h-11 border-y-2 border-primary text-base font-semibold text-brand-deep",
};

/** What happened, as a mark before an entry on a phone; the entry's own words say the same. */
export type Mark = { icon: LucideIcon; role: Role };
export const MARK_LOOK: Record<Role, string> = {
  neutral: "bg-status-neutral-soft text-status-neutral-text",
  info: "bg-status-info-soft text-status-info-text",
  warning: "bg-status-warning-soft text-status-warning-text",
  success: "bg-status-success-soft text-status-success-text",
  danger: "bg-status-danger-soft text-status-danger-text",
};

/** Each column's place on a phone, by its key. */
function places<R>(columns: Column<R>[]) {
  const title = columns.find((c) => c.phone === "title") ?? columns.find((c) => !c.phone);
  const end =
    columns.find((c) => c.phone === "end") ?? columns.find((c) => !c.phone && c !== title && c.type === "status");
  return new Map(
    columns.map((c) => [
      c.key,
      c === title ? "title" : c === end ? "end" : (c.phone ?? (c.type === "actions" ? "actions" : "pair")),
    ]),
  );
}

/**
 * The one table (plan §6): 32 px header (sticky), 36 px rows, 40 px when a row holds a control (an actions column; a
 * selection box's 24 px target fits the 36 px row, §4.6). A `money` or `fils` column is right-aligned and its header says "(AED)", and a plain number (or null) in it is drawn by `<Money bare />`.
 * `selected` ticks rows and shows the bulk bar above, only while something is selected. `totals` is a row of cells by
 * column key. With no rows it shows `empty` instead of the table. Selection boxes are native checkboxes named
 * "select" so a form can submit them; the page decides what a selection does through `bulk`.
 * `select` is the client-side form of the same thing for a list whose boxes belong to a form elsewhere (`bulk` holds
 * that form): the header box ticks every box that can be ticked, the bar floats in as soon as one is ticked, and a row
 * that `blocked` answers with a reason shows a disabled box that says why in a tooltip.
 * On a phone nothing scrolls sideways (ADR-062): a table of up to three columns wraps its words, a wider one becomes a
 * list, each row an entry that opens wherever it is pressed (app/globals.css; `phone` here and on a column). It stays
 * the same table, so its roles are written out: a browser drops them from a table that is not laid out as one.
 * How the entries stand is the page's to say (ADR-064): together on one surface; as `cards`, where each has more than a
 * line to it; under the `day` they are of; with a `person`'s initials or a `mark` before them.
 */
export function Table<R>({
  label,
  columns,
  rows,
  rowId,
  rowLabel,
  selected,
  bulk,
  totals,
  empty,
  select,
  testId,
  caption,
  hideHeader,
  showCount,
  rowTestId,
  rowCurrent,
  rowAfter,
  after,
  phone = columns.length > 3 ? "list" : "table",
  person,
  mark,
  day,
  group,
  sum,
  tiles,
}: {
  label: string;
  columns: Column<R>[];
  rows: R[];
  rowId: (row: R) => string;
  rowLabel?: (row: R) => string;
  selected?: string[];
  bulk?: ReactNode;
  totals?: Record<string, ReactNode | CellSpan>;
  empty: ReactNode;
  select?: SelectSpec<R>;
  /** `data-testid` of the table. */
  testId?: string;
  /** A line above the table, for the unit or a note. */
  caption?: ReactNode;
  /** No header row, for a small split; `label` still names the table. */
  hideHeader?: boolean;
  /** The "N rows" line, only under a list that can be long (Submissions, Students, Allocation, Fee accounts, Payments). */
  showCount?: boolean;
  /** `data-testid` of a row. */
  rowTestId?: (row: R) => string | undefined;
  /** The row whose record is open elsewhere on the page: marked `aria-current` and drawn selected. */
  rowCurrent?: (row: R) => boolean;
  /** Rows (`<tr>`s) drawn right after a row. */
  rowAfter?: (row: R) => ReactNode;
  /** Rows (`<tr>`s) drawn at the end of the body; with it the table shows even with no rows. */
  after?: ReactNode;
  /** What it is on a phone: a `list` of entries, a card for each (`cards`), or still a `table`, for up to three narrow columns. */
  phone?: "list" | "cards" | "table";
  /** Whom a row is about, in a list of people: a phone shows their initials before the entry (ADR-063). */
  person?: (row: R) => string | null;
  /** What happened in a row, in a list of money that came and went: a phone shows it as a mark before the entry. */
  mark?: (row: R) => Mark;
  /** The day a row is of, in words, in a list in the order of days: a phone says it once, over that day's entries. */
  day?: (row: R) => string;
  /** The heading a row of a statement stands under: a band over its rows, which a list on a phone says as it does a day. */
  group?: (row: R) => string | undefined;
  /** A row that is what its group comes to, or the whole statement. */
  sum?: (row: R) => "group" | "report" | undefined;
  /** The `tile` or `more` columns are many: a phone shows them once this is ticked ("Show each month"). */
  tiles?: string;
}) {
  if (rows.length === 0 && after === undefined) return <>{empty}</>;
  const selectable = selected !== undefined || select !== undefined;
  const picked = new Set(selected);
  const place = places(columns);
  const rowH = columns.some((c) => c.type === "actions") ? "h-10" : "h-9";
  // the rows of each day, or group, are a body of their own; without them there is one
  const days: { day?: string; rows: R[] }[] = [];
  for (const r of rows) {
    const of = (day ?? group)?.(r);
    const open = days.at(-1);
    if (open && open.day === of) open.rows.push(r);
    else days.push({ day: of, rows: [r] });
  }
  if (!days.length) days.push({ rows: [] });
  return (
    <div className="flex min-w-0 flex-col gap-2" data-box={phone}>
      {tiles && (
        <label className="flex min-h-11 items-center gap-3 text-sm md:hidden">
          <input type="checkbox" data-tiles="" className="size-5 accent-primary" />
          {tiles}
        </label>
      )}
      {!select && picked.size > 0 && (
        <div
          role="region"
          aria-label="Selection"
          className="flex min-h-10 items-center gap-4 rounded-md bg-accent px-3 text-sm"
        >
          <span className="font-semibold tabular-nums">{picked.size} selected</span>
          {bulk}
        </div>
      )}
      {/* a table wider than its place scrolls in this box, sideways only, so the header stays sticky (ScrollBox) */}
      {/* relative: the hidden texts of the cells stay in this box and do not widen one around it */}
      <ScrollBox className="relative max-lg:overflow-x-auto">
        <table
          role="table"
          className="w-full border-collapse text-sm"
          aria-label={label}
          data-testid={testId}
          data-phone={phone === "cards" ? "list" : phone}
          data-cards={phone === "cards" ? "" : undefined}
          data-pairs={phone === "table" && columns.length === 2 && isMoney(columns[1]!) ? "" : undefined}
        >
          {caption && <caption className="py-2 text-left text-xs text-muted-foreground">{caption}</caption>}
          {!hideHeader && (
            <thead role="rowgroup">
              <tr role="row" className="h-8">
                {selectable && (
                  <th
                    role="columnheader"
                    scope="col"
                    data-cell="select"
                    className="sticky top-(--bar) z-10 w-8 border-b border-border bg-background px-2 py-0"
                  >
                    {select ? (
                      <SelectAll
                        form={select.form}
                        label={select.allLabel}
                        disabled={rows.every((r) => select.blocked?.(r))}
                      />
                    ) : (
                      <span className="sr-only">Select</span>
                    )}
                  </th>
                )}
                {columns.map((c) => (
                  <th
                    key={c.key}
                    role="columnheader"
                    scope="col"
                    // a phone's entries end with this amount: its heading stays, to say which (under days a mark says it)
                    data-cell={
                      isMoney(c) && place.get(c.key) === "end" && c.header !== "Amount" && !day ? "end" : undefined
                    }
                    className={`sticky top-(--bar) z-10 border-b border-border px-3 py-0 text-xs font-normal text-muted-foreground ${c.shaded ? "bg-accent" : "bg-background"} ${ALIGN[c.type ?? "text"]}`}
                  >
                    {c.hint ? (
                      <span className="inline-flex items-center gap-1.5">
                        {heading(c)}
                        {c.hint}
                      </span>
                    ) : (
                      heading(c)
                    )}
                    {c.sub && <span className="block text-xs font-normal text-subtle-foreground">{c.sub}</span>}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          {days.map((d, i) => (
            <tbody key={i} role="rowgroup" data-day={d.day}>
              {group && i > 0 && (
                <tr data-band="" aria-hidden="true">
                  <td colSpan={columns.length} className="h-4" />
                </tr>
              )}
              {group && d.day && (
                <tr role="row" data-band="" className="h-9 bg-accent">
                  <th
                    role="rowheader"
                    scope="rowgroup"
                    colSpan={columns.length}
                    className="px-3 text-left font-semibold text-brand-deep"
                  >
                    <span className="text-sm">{d.day}</span>
                  </th>
                </tr>
              )}
              {d.rows.map((r) => {
                const id = rowId(r);
                const on = picked.has(id);
                return (
                  <Fragment key={id}>
                    <tr
                      role="row"
                      aria-selected={selectable ? on : undefined}
                      aria-current={rowCurrent?.(r) ? "true" : undefined}
                      data-testid={rowTestId?.(r)}
                      className={`${SUM[sum?.(r) ?? "none"] || `${rowH} border-b border-border`} ${on || rowCurrent?.(r) ? "bg-accent" : ""}`}
                    >
                      {selectable && (
                        <td role="cell" data-cell="select" className="w-8 px-2 py-0">
                          {select ? (
                            <RowBox r={r} select={select} label={rowLabel ? `Select ${rowLabel(r)}` : "Select row"} />
                          ) : (
                            <input
                              type="checkbox"
                              name="select"
                              value={id}
                              defaultChecked={on}
                              aria-label={rowLabel ? `Select ${rowLabel(r)}` : "Select row"}
                              className={checkboxClass}
                            />
                          )}
                        </td>
                      )}
                      {cells(columns, place, (c) => c.cell(r), true, person?.(r), mark?.(r))}
                    </tr>
                    {rowAfter?.(r)}
                  </Fragment>
                );
              })}
              {i === days.length - 1 && after}
            </tbody>
          ))}
          {totals && (
            <tfoot role="rowgroup">
              <tr role="row" className="h-9 bg-muted font-semibold">
                {selectable && <td role="cell" />}
                {cells(columns, place, (c) => totals[c.key], false)}
              </tr>
            </tfoot>
          )}
        </table>
      </ScrollBox>
      {showCount && (
        <p className="text-xs text-subtle-foreground max-md:hidden">
          {rows.length === 1 ? "1 row" : `${rows.length} rows`}
        </p>
      )}
      {select && <BulkBar form={select.form}>{bulk}</BulkBar>}
    </div>
  );
}

const isMoney = (c: { type?: ColumnType }) => c.type === "money" || c.type === "fils";
const heading = (c: { header: string; type?: ColumnType }) => (isMoney(c) ? `${c.header} (AED)` : c.header);

/** The `<td>`s of one row; a cell that spans skips the columns it covers. */
function cells<R>(
  columns: Column<R>[],
  place: Map<string, string>,
  get: (c: Column<R>) => ReactNode | CellSpan,
  money = true,
  person?: string | null,
  mark?: Mark,
) {
  const out: ReactNode[] = [];
  // a phone sets a dot between two facts of the line under the title, never after the last one it shows
  const facts = columns.filter((c) => {
    if (place.get(c.key) !== "line") return false;
    const v = get(c);
    // an institution takes a line of its own under them
    return (
      v != null && v !== "" && v !== false && !(isValidElement(v) && (v.type === Empty || v.type === InstitutionName))
    );
  });
  const last = facts.at(-1)?.key;
  for (let i = 0; i < columns.length;) {
    const c = columns[i]!;
    const raw = get(c);
    const span = isSpan(raw) ? Math.max(1, Math.min(raw.span, columns.length - i)) : 1;
    const v = isSpan(raw) ? raw.content : raw;
    out.push(
      <td
        key={c.key}
        role="cell"
        colSpan={span > 1 ? span : undefined}
        data-cell={place.get(c.key) === "more" ? "pair" : place.get(c.key)}
        data-later={place.get(c.key) === "more" ? "" : undefined}
        data-money={isMoney(c) ? "" : undefined}
        data-initials={(person && place.get(c.key) === "title" && initials(person)) || undefined}
        data-mark={mark && place.get(c.key) === "title" ? "" : undefined}
        data-more-facts={facts.includes(c) && c.key !== last ? "" : undefined}
        data-label={
          isSpan(raw)
            ? raw.label
            : [heading(c), typeof c.sub === "string" && c.sub].filter(Boolean).join(", ") || undefined
        }
        className={`px-3 py-1 ${ALIGN[c.type ?? "text"]} ${c.type === "numeric" || isMoney(c) ? "tabular-nums" : ""}`}
      >
        {mark && place.get(c.key) === "title" && (
          <span data-icon="" aria-hidden="true" className={`hidden ${MARK_LOOK[mark.role]}`}>
            <mark.icon className="size-5" />
          </span>
        )}
        {money && isMoney(c) && (typeof v === "number" || v == null) ? (
          <Money value={v} bare fils={c.type === "fils"} />
        ) : (
          v
        )}
      </td>,
    );
    i += span;
  }
  return out;
}

function RowBox<R>({ r, select, label }: { r: R; select: SelectSpec<R>; label: string }) {
  const why = select.blocked?.(r) ?? null;
  const box = (
    <input
      type="checkbox"
      form={select.form}
      name={select.name(r)}
      disabled={why !== null}
      aria-label={label}
      className={checkboxClass}
    />
  );
  // a disabled box takes no hover or focus, so its wrapper carries the tooltip and is the keyboard stop
  return why === null ? (
    <span className="inline-flex size-6 items-center justify-center">{box}</span>
  ) : (
    <Tooltip content={why}>
      <span tabIndex={0} className="inline-flex size-6 items-center justify-center rounded-sm">
        {box}
        <span className="sr-only">{why}</span>
      </span>
    </Tooltip>
  );
}

/** The one way a list row opens: its name, as a link. On a phone the whole entry is the link (app/globals.css). */
export const ROW_LINK = "row-link font-semibold text-primary underline-offset-4 hover:underline max-md:text-foreground";
