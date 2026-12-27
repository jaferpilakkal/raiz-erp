import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Seen } from "@/components/books/Seen";
import { LockSection } from "@/components/LockSection";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MOVED } from "@/components/ui/marks";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { saveSupplierAction } from "@/lib/actions/books";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { entryLabel } from "@/lib/books/kinds";
import type { BookRow } from "@/lib/books/owed";
import { seenOf } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { entryFilters } from "@/lib/db/books/entries";
import { bookList, bookOf } from "@/lib/db/books/owed";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { formatDay, formatMonth } from "@/lib/format";
import { parseBookQuery } from "@/lib/validators/books";

/** A7, a book: every line of an account, a person, a supplier or a category, with the balance after it. */
export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { one } = scope;
  if (!one.goLive) redirect(`/accounts/money?institution=${one.id}`);
  const { of: asked, month } = parseBookQuery(q, today());
  const [groups, { months }] = await Promise.all([bookList(db(), one.id), entryFilters(db(), one.id, today())]);
  // another institution picked here has other books: its first one, Cash in hand
  const id = groups.flatMap((g) => g.books).find((b) => b.value === asked)?.value ?? groups[0].books[0].value;
  const book = (await bookOf(db(), one.id, id, month))!;

  /** The first line is what came from the months before. */
  const rows: (Pick<BookRow, "id" | "balance"> & Partial<BookRow>)[] = [
    { id: "forward", balance: book.forward },
    ...book.rows,
  ];
  const columns: Column<(typeof rows)[number]>[] = [
    { key: "date", header: "Date", phone: "day", type: "date", cell: (r) => r.date && <DateText value={r.date} /> },
    {
      key: "what",
      header: "What",
      phone: "title",
      cell: ({ kind, ...r }) =>
        !kind ? (
          "Brought forward"
        ) : r.receipts ? (
          `Fee payments, ${r.receipts} receipts`
        ) : (
          <span className="inline-flex items-center gap-2 md:whitespace-nowrap">
            <Link
              href={`/accounts/entries?${new URLSearchParams({ institution: one.id, month: r.date!.slice(0, 7), open: r.id })}`}
              className={ROW_LINK}
            >
              {entryLabel(kind)}
            </Link>
            {r.late && <Badge role="warning">Late</Badge>}
          </span>
        ),
    },
    {
      key: "details",
      header: "Details",
      phone: "line",
      cell: (r) => (
        <div className="md:min-w-48">{!r.receipts && r.kind !== "opening" && <MetaList>{r.details}</MetaList>}</div>
      ),
    },
    {
      key: "in",
      header: book.holdsMoney ? "In" : "Added",
      phone: "end",
      type: "fils",
      cell: ({ fils = 0 }) => (fils > 0 ? fils : ""),
    },
    {
      key: "out",
      header: book.holdsMoney ? "Out" : "Taken off",
      phone: "end",
      type: "fils",
      cell: ({ fils = 0 }) => (fils < 0 ? -fils : ""),
    },
    { key: "balance", header: "Balance", phone: "pair", type: "fils", cell: (r) => r.balance },
  ];

  return (
    <Page template="list">
      <BooksHeader
        title={`Book of ${book.name}`}
        {...scope}
        actions={
          <ExportMenu
            href={`/api/books/book/export?${new URLSearchParams({ institution: one.id, of: id, month: month ?? "all" })}`}
          />
        }
        pick={
          <>
            <Field label="Book">
              <Select name="of" defaultValue={id} className="w-auto max-w-72">
                {groups.map((g) => (
                  <optgroup key={g.title} label={g.title}>
                    {g.books.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Month">
              <Select name="month" defaultValue={month ?? "all"} className="w-auto">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
                <option value="all">All months</option>
              </Select>
            </Field>
          </>
        }
      />
      <div className="grid gap-6">
        {book.balanceIs && <p className="text-sm text-muted-foreground">The balance is {book.balanceIs}.</p>}
        <Table
          label={`Book of ${book.name}`}
          testId="book"
          columns={columns}
          rows={rows}
          rowId={(r) => r.id}
          mark={(r) => MOVED[!r.fils ? "between" : r.fils > 0 ? "in" : "out"]}
          day={(r) => (r.date ? formatDay(r.date) : "Before")}
          empty={null}
        />
        {book.party && (
          <LockSection
            key={id}
            title="Name"
            onUnlock={unlockAction.bind(null, "books", "supplier", one.id)}
            onSave={saveSupplierAction.bind(null, one.id)}
            view={
              <DescriptionList
                columns={2}
                items={[
                  { label: "Name", value: book.party.name },
                  { label: "Offered while typing a name", value: book.party.isActive ? "Yes" : "No" },
                ]}
              />
            }
            grid
            fields={
              <>
                <Seen value={seenOf([{ id, ...book.party }])} />
                <Field label="Name" required>
                  <Input name={`name.${id}`} defaultValue={book.party.name} maxLength={80} required />
                </Field>
                <Checkbox
                  name={`active.${id}`}
                  defaultChecked={book.party.isActive}
                  label="Offered while typing a name"
                />
              </>
            }
          />
        )}
      </div>
    </Page>
  );
}
