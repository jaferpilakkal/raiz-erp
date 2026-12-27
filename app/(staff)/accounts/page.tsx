import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BooksHeader } from "@/components/books/BooksHeader";
import { PickerForm } from "@/components/PickerForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ChartCard } from "@/components/ui/chart-card";
import { ChartColumns } from "@/components/ui/chart-columns";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Figure, Figures, PAIRS } from "@/components/ui/figures";
import { InstitutionName } from "@/components/ui/institution-name";
import { accountMark } from "@/components/ui/marks";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table } from "@/components/ui/table";
import { lookAtEntryAction } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import type { Result } from "@/lib/books/dashboard";
import { today } from "@/lib/db/applications";
import { accountsDashboard } from "@/lib/db/books/dashboard";
import { ALL, firstDay, reportScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { parseWithoutVat, WITHOUT } from "@/lib/validators/books";

const TITLE = "Accounts dashboard";
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
/** The figures that switch between Including VAT and Without VAT, each on its own (the client, 18 Dec 2026). */
const SWITCHES = { income: "Income", expenses: "Expenses", left: "Left" } as const;

/** A1: what waits for the accountant, the money there is, and what came in and went out. */
export default async function AccountsDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await reportScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { all, one, together } = scope;
  const of = scope.of.filter((i) => i.goLive <= today());
  const without = parseWithoutVat(q);
  const names = Object.keys(SWITCHES) as (keyof typeof SWITCHES)[];
  const keep = Object.fromEntries(names.filter((k) => without[k]).map((k) => [k, WITHOUT]));
  const header = { title: TITLE, all, one, together, keep };
  if (!of.length)
    return (
      <Page template="dashboard">
        <BooksHeader {...header} />
        <EmptyState>
          {scope.of.length ? (
            <>
              Accounts starts here on <DateText value={firstDay(scope.of)} />.
            </>
          ) : (
            <>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</>
          )}
        </EmptyState>
      </Page>
    );

  const d = await accountsDashboard(db(), of, today(), without);
  const at = (screen: string) =>
    `/accounts/${screen}${together ? "" : `?${new URLSearchParams({ institution: one.id })}`}`;
  const month = formatMonth(today().slice(0, 7)).split(" ")[0];
  // what the next return should come to: paid to the government, or coming back from it
  const net = d.vat.owed - d.vat.reclaim;
  const settling = net < 0 ? ({ form: "vat_refunded", label: "Receive a VAT refund" } as const) : ({ form: "vat_paid", label: "Pay VAT" } as const); // prettier-ignore
  const result = (label: string, testId: string, r: Result, note?: ReactNode) => (
    <Figure label={label} value={<Money value={r.left} fils />} testId={testId}>
      <dl className={PAIRS}>
        <dt>Income</dt>
        <dd>
          <Money value={r.income} bare fils />
        </dd>
        <dt>Expenses</dt>
        <dd>
          <Money value={r.expenses} bare fils />
        </dd>
      </dl>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </Figure>
  );
  const owed = (title: string, testId: string, rows: typeof d.owedTo, none: string, note?: string) => (
    <Section
      title={title}
      actions={
        <Link href={at("owed")} className={buttonVariants({ variant: "link" })} aria-label={`${title}, all`}>
          All
        </Link>
      }
    >
      <Table
        label={title}
        testId={testId}
        rows={rows}
        rowId={(r) => r.label}
        empty={<EmptyState>{none}</EmptyState>}
        columns={[
          { key: "who", header: "Kind", cell: (r) => r.label },
          { key: "amount", header: "Amount", type: "fils", cell: (r) => r.fils },
        ]}
      />
      {note && <p className="pt-3 text-xs text-muted-foreground">{note}</p>}
    </Section>
  );

  return (
    <Page template="dashboard">
      <BooksHeader
        {...header}
        actions={
          <Link href={at("add")} className={buttonVariants()}>
            Add
          </Link>
        }
      />
      <div className="grid gap-8 max-md:gap-6">
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-3">
          <Section title="Needs action" className="lg:col-span-2">
            <Table
              label="Needs action"
              testId="needs-action"
              phone="list"
              rows={d.actions}
              rowId={(a) => a.institution + a.text}
              empty={<EmptyState>Nothing waits for you.</EmptyState>}
              columns={[
                {
                  key: "when",
                  header: "When",
                  phone: "end",
                  type: "status",
                  cell: (a) => <Badge role={a.role}>{a.tag}</Badge>,
                },
                ...(together
                  ? [
                      {
                        key: "institution",
                        header: "Institution",
                        phone: "line" as const,
                        cell: (a: (typeof d.actions)[number]) => <InstitutionName name={a.institution} />,
                      },
                    ]
                  : []),
                { key: "what", header: "What", phone: "title", cell: (a) => a.text },
                {
                  key: "link",
                  header: "",
                  cell: (a) =>
                    "look" in a ? (
                      <form
                        action={lookAtEntryAction.bind(null, a.look.institutionId, a.look.entryId, a.look.month)}
                        className="contents"
                      >
                        <button className={`${ROW_LINK} whitespace-nowrap`} aria-label={`${a.link}: ${a.text}`}>
                          {a.link}
                        </button>
                      </form>
                    ) : (
                      <Link
                        href={a.href}
                        className={`${ROW_LINK} whitespace-nowrap`}
                        aria-label={`${a.link}: ${a.text}`}
                      >
                        {a.link}
                      </Link>
                    ),
                },
              ]}
            />
          </Section>
          <div className="grid gap-6">
            <Section title="Money today">
              <Table
                label="Money today"
                testId="money-today"
                phone="list"
                rows={d.money}
                rowId={(m) => m.id}
                mark={(m) => accountMark(m.type)}
                empty={null}
                columns={[
                  {
                    key: "name",
                    header: "Account",
                    phone: "title",
                    cell: (m) =>
                      together ? (
                        <div className="grid">
                          {m.name}
                          <span className="text-xs">
                            <InstitutionName name={m.institution} />
                          </span>
                        </div>
                      ) : (
                        m.name
                      ),
                  },
                  { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (m) => m.fils },
                ]}
                totals={{ name: "Total", amount: <Money value={d.money.reduce((t, m) => t + m.fils, 0)} bare fils /> }}
              />
            </Section>
            <Section title="On its way to the bank">
              <Table
                label="On its way to the bank"
                testId="on-its-way"
                phone="list"
                rows={d.waiting}
                rowId={(w) => w.key}
                empty={null}
                columns={[
                  { key: "name", header: "Kind", phone: "title", cell: (w) => w.name },
                  {
                    key: "oldest",
                    header: "Oldest",
                    phone: "line",
                    type: "status",
                    cell: (w) => w.days !== null && (w.late ? <Badge role="danger">{days(w.days)}</Badge> : days(w.days)), // prettier-ignore
                  },
                  { key: "amount", header: "Amount", phone: "end", type: "fils", cell: (w) => w.fils },
                ]}
              />
            </Section>
            <Section
              title="VAT not settled yet"
              actions={
                !together && (
                  <Link
                    href={`/accounts/add?${new URLSearchParams({ institution: one.id, form: settling.form })}`}
                    className={buttonVariants({ variant: "link" })}
                  >
                    {settling.label}
                  </Link>
                )
              }
            >
              <Table
                label="VAT not settled yet"
                testId="vat-not-settled"
                rows={[
                  { label: "VAT owed", fils: d.vat.owed },
                  { label: "VAT to reclaim", fils: d.vat.reclaim },
                ]}
                rowId={(r) => r.label}
                empty={null}
                columns={[
                  { key: "kind", header: "Kind", cell: (r) => r.label },
                  { key: "amount", header: "Amount", type: "fils", cell: (r) => r.fils },
                ]}
                totals={{
                  kind: net < 0 ? "To receive when filed" : "To pay when filed",
                  amount: <Money value={Math.abs(net)} bare fils />,
                }}
              />
            </Section>
          </div>
        </div>
        <Section bare title="Income less expenses">
          <PickerForm key={JSON.stringify(keep)} className="mb-4">
            <input type="hidden" name="institution" value={together ? ALL : one.id} />
            <ScopeBar label="VAT in the figures">
              {names.map((k) => (
                <Field key={k} label={SWITCHES[k]}>
                  <Select name={k} defaultValue={without[k] ? WITHOUT : ""} className="w-auto">
                    <option value="">Including VAT</option>
                    <option value={WITHOUT}>Without VAT</option>
                  </Select>
                </Field>
              ))}
            </ScopeBar>
          </PickerForm>
          <Figures>
            {result("Left today", "result-today", d.today)}
            {result(`Left in ${month} so far`, "result-month", d.month)}
            {result(
              "Left this year",
              "result-year",
              d.year,
              <>
                since <DateText value={d.since} />
              </>,
            )}
          </Figures>
          <p className="pt-3 text-xs text-muted-foreground">
            Including VAT, income is the money received and expenses the money spent, VAT and all.
          </p>
        </Section>
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-4">
          <ChartCard
            title="Income and expenses by month"
            note={`Since ${formatDate(d.since)}`}
            className="lg:col-span-2"
            testId="chart-months"
          >
            <ChartColumns
              label="Income and expenses by month"
              head={["Month", "Income", "Expenses"]}
              empty="Nothing has come in or gone out this year."
              legend={[
                { tone: "purple", label: "Income" },
                { tone: "neutral", label: "Expenses" },
              ]}
              columns={d.months.map((m) => ({
                label: formatMonth(m.month).slice(0, 3),
                short: formatMonth(m.month).charAt(0),
                name: `${formatMonth(m.month)}${m.soFar ? " so far" : ""}`,
                value: Math.round(m.income / 100),
                text: formatFils(m.income),
                second: { value: Math.round(m.expenses / 100), text: formatFils(m.expenses), tone: "neutral" },
              }))}
            />
          </ChartCard>
          {owed(
            "Owed to the school",
            "owed-to",
            d.owedTo,
            "Nobody owes the school now.",
            "Fees still owed are in Fee collection, not here.",
          )}
          {owed("Owed by the school", "owed-by", d.owedBy, "The school owes nobody now.")}
        </div>
      </div>
    </Page>
  );
}
