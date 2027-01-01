import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { PayAdvanceForm } from "@/components/books/PayAdvanceForm";
import { PaidDialog } from "@/components/hr/PaidDialog";
import { Dialog } from "@/components/Dialog";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { MetaList } from "@/components/ui/meta-list";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { Tag } from "@/components/ui/tag";
import { requireUser } from "@/lib/auth";
import { AGES, owedRows } from "@/lib/books/owed";
import { today } from "@/lib/db/applications";
import { moneyAccounts, owedItems } from "@/lib/db/books/owed";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { advancesToPay, salariesToPay, sheetOf } from "@/lib/db/hr/salaries";
import { formatMonth } from "@/lib/format";
import { parseAge } from "@/lib/validators/books";

type Row = ReturnType<typeof owedRows>[number];

/** A6, Owed & advances: who owes the school, whom the school owes, and for how long. A name opens their book. */
export default async function OwedPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string; age?: string; pay?: string; salary?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, q.institution);
  if (!scope) notFound();
  const { one } = scope;
  const age = parseAge(q.age);
  const kept = new URLSearchParams({ institution: one.id, ...(age && { age }) });
  const [[to, by], advances, salaries] = await Promise.all([
    Promise.all(
      (["owed_to", "owed_by"] as const).map(async (side) => owedRows(await owedItems(db(), one.id, side), today(), age)), // prettier-ignore
    ),
    advancesToPay(db(), one.id),
    salariesToPay(db(), one.id, today()),
  ]);
  const here = `/accounts/owed?${kept}`;
  const paying = advances.find((a) => a.id === q.pay);
  const salary = salaries.find((s) => s.id === q.salary);
  const salaryName = (s: (typeof salaries)[number]) => (s.who ? `Last salary of ${s.who}` : formatMonth(s.month));
  const accounts = paying && one.goLive && one.goLive <= today() ? await moneyAccounts(db(), one.id, today()) : [];

  const columns: Column<Row>[] = [
    {
      key: "who",
      header: "Who",
      phone: "title",
      cell: (r) =>
        r.partyId && (
          <span className="inline-flex items-center gap-2">
            <Link
              href={`/accounts/money/book?${new URLSearchParams({ institution: one.id, of: r.partyId, month: "all" })}`}
              className={ROW_LINK}
            >
              {r.who}
            </Link>
            {(r.kind === "staff" || r.kind === "director") && <Tag>{r.kind}</Tag>}
          </span>
        ),
    },
    {
      key: "for",
      header: "For",
      phone: "line",
      cell: (r) => (
        <MetaList>
          {r.for}
          {r.reference}
          {r.dueOn && (
            <>
              due <DateText value={r.dueOn} />
            </>
          )}
        </MetaList>
      ),
    },
    { key: "age", header: "Age", phone: "line", cell: (r) => r.age },
    { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (r) => r.fils },
  ];
  const list = (title: string, name: string, rows: Row[], none: string) => (
    <Section title={title} actions={<ExportMenu href={`/api/books/${name}/export?${kept}`} />}>
      <Table
        label={title}
        testId={name}
        columns={columns}
        rows={rows}
        rowId={(r) => r.item}
        totals={{ who: "Total", amount: <Money value={rows.reduce((sum, r) => sum + r.fils, 0)} bare fils /> }}
        empty={<EmptyState centered>{age ? "Nothing of that age." : none}</EmptyState>}
      />
    </Section>
  );

  return (
    <Page template="list">
      <BooksHeader
        title="Owed & advances"
        {...scope}
        pick={
          one.goLive && (
            <Field label="Age">
              <Select name="age" defaultValue={age ?? ""} className="w-auto">
                <option value="">All</option>
                {Object.entries(AGES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          )
        }
      />
      {advances.length > 0 && (
        <Section
          title="Salary advances to pay out"
          className="mb-8"
          actions={<Badge role="warning">{`${advances.length} waiting`}</Badge>}
        >
          <Table
            label="Salary advances to pay out"
            testId="advances-to-pay"
            caption="Added by HR. The month's salaries wait until each one is paid out."
            rows={advances}
            rowId={(a) => a.id}
            person={(a) => a.who}
            columns={[
              { key: "who", header: "Person", cell: (a) => a.who },
              {
                key: "added",
                header: "Added by HR",
                cell: (a) => (
                  <MetaList>
                    <DateText value={a.addedOn} />
                    {a.addedBy}
                  </MetaList>
                ),
              },
              { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (a) => a.fils },
              {
                key: "over",
                header: "Taken back over",
                phone: "pair",
                cell: (a) => `${a.months} month${a.months === 1 ? "" : "s"}`,
              },
              {
                key: "pay",
                header: "",
                type: "actions",
                cell: (a) => (
                  <Link
                    href={`${here}&pay=${a.id}`}
                    scroll={false}
                    prefetch={false}
                    className={ROW_LINK}
                    aria-label={`Pay out the advance of ${a.who}`}
                  >
                    Pay out
                  </Link>
                ),
              },
            ]}
            empty={null}
          />
        </Section>
      )}
      {salaries.length > 0 && (
        <Section
          title="Salaries to pay"
          className="mb-8"
          actions={<Badge role="warning">{`${salaries.length} waiting`}</Badge>}
        >
          <Table
            label="Salaries to pay"
            testId="salaries-to-pay"
            rows={salaries}
            rowId={(s) => s.id}
            columns={[
              {
                key: "of",
                header: "Salaries",
                phone: "title",
                // the month's sheet, with each account: a last salary's is in its window
                cell: (s) =>
                  s.who ? (
                    salaryName(s)
                  ) : (
                    <Link
                      href={`/hr/salaries?${new URLSearchParams({ institution: one.id, month: s.month })}`}
                      prefetch={false}
                      className={ROW_LINK}
                    >
                      {salaryName(s)}
                    </Link>
                  ),
              },
              {
                key: "finalized",
                header: "Finalized by HR",
                phone: "line",
                cell: (s) => (
                  <MetaList>
                    <DateText value={s.finalizedOn} />
                    {s.finalizedBy}
                  </MetaList>
                ),
              },
              { key: "bank", header: "Bank file", phone: "pair", type: "fils", cell: (s) => s.bank },
              { key: "hand", header: "By hand", phone: "pair", type: "fils", cell: (s) => s.hand },
              { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (s) => s.bank + s.hand },
              {
                key: "pay",
                header: "",
                type: "actions",
                cell: (s) => (
                  <Link
                    href={`${here}&salary=${s.id}`}
                    scroll={false}
                    prefetch={false}
                    className={ROW_LINK}
                    aria-label={`Pay: ${salaryName(s)}`}
                  >
                    Pay
                  </Link>
                ),
              },
            ]}
            empty={null}
          />
        </Section>
      )}
      {salary && (
        <PaidDialog
          run={salary}
          of={salary.who ? `the last salary of ${salary.who}` : salaryName(salary)}
          rows={await sheetOf(salary.id)}
          institutionId={one.id}
          closeHref={here}
        />
      )}
      {paying && (
        <Dialog title="Pay out an advance" closeHref={here} closeButton={false}>
          <PayAdvanceForm
            advance={paying}
            accounts={accounts.map((a) => ({ value: a.id, label: a.name }))}
            today={today()}
            closeHref={here}
          />
        </Dialog>
      )}
      {one.goLive === null ? (
        <EmptyState>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</EmptyState>
      ) : (
        <div className="grid gap-8">
          {list("Owed to the school", "owed-to-the-school", to, "Nobody owes the school now.")}
          {list("Owed by the school", "owed-by-the-school", by, "The school owes nobody now.")}
        </div>
      )}
    </Page>
  );
}
