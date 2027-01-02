import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Balances } from "@/components/books/Balances";
import { FeesDue } from "@/components/books/FeesDue";
import { SetAsideDialog } from "@/components/books/SetAsideDialog";
import { SheetTable } from "@/components/books/SheetTable";
import { Statement } from "@/components/books/Statement";
import { Tasks } from "@/components/books/Tasks";
import { Transactions } from "@/components/books/Transactions";
import { PickerForm } from "@/components/PickerForm";
import { PrintButton } from "@/components/PrintButton";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChartColumns } from "@/components/ui/chart-columns";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import type { AuthUser } from "@/lib/authz";
import type { Owed } from "@/lib/books/owed";
import { besides, BYS, periodsOf, type By, type Period } from "@/lib/books/period";
import { sidesOf, type Report } from "@/lib/books/reports";
import { total } from "@/lib/books/sheet";
import { today } from "@/lib/db/applications";
import { sheetView, underSheet } from "@/lib/db/books/dashboard";
import type { Started } from "@/lib/db/books/scope";
import type { sheet } from "@/lib/db/books/sheet";
import { db } from "@/lib/db/client";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import type { parseSheetQuery } from "@/lib/validators/books";

type Of = Awaited<ReturnType<typeof sheet>>;
const Aside = ({ children }: { children: string }) => <span className="text-sm text-muted-foreground">{children}</span>;
const State = ({ closed }: { closed: boolean }) => (
  <Badge role={closed ? "success" : "warning"}>{closed ? "Closed" : "Open"}</Badge>
);

/** One institution's sheet of the time asked for, and under it what it is made of and what stood open at its end. */
export async function Sheets({
  of,
  user,
  asked,
}: {
  of: Started;
  user: AuthUser;
  asked: ReturnType<typeof parseSheetQuery>;
}) {
  const now = today();
  const { calendar, period: p, sheet: s, listed, parts, fees } = await sheetView(user, of, asked, now);
  const under = await underSheet(db(), of, p.to, now);
  const beside = besides(p, calendar);
  const to = (by: By, on?: string) => `/accounts?${new URLSearchParams({ institution: of.id, by, ...(on && { on }) })}`;
  const print = (what: string, q: Record<string, string>) =>
    `/print/accounts-${what}?${new URLSearchParams({ institution: of.id, ...q })}`;
  const arrow = (name: string, on: string | undefined, Icon: typeof ChevronLeft) =>
    on ? (
      <Link
        prefetch={false}
        aria-label={name}
        href={to(p.by, on)}
        className={buttonVariants({ variant: "secondary", size: "icon" })}
      >
        <Icon />
      </Link>
    ) : (
      <Button type="button" variant="secondary" size="icon" aria-label={name} disabled>
        <Icon />
      </Button>
    );
  // what is set aside changes on an open day only
  const open = p.by === "day" && !s.closed;
  const here = `${to("day", p.key)}${asked.show ? `&show=${asked.show}` : ""}`;
  const changing =
    (open && asked.update && [...parts.cash, ...parts.bank].find((x) => x.setAside?.account === asked.update)) || null;
  const net = under.vat.receivable - under.vat.payable;
  const settling = net > 0 ? { form: "vat_refunded", label: "Record refund" } : { form: "vat_paid", label: "Pay VAT" };

  return (
    <>
      <Section
        title={p.title}
        testId="sheet"
        actions={<PrintButton variant="secondary" href={print("sheet", { by: p.by, on: p.key })} />}
      >
        <div className="mb-3 grid gap-3">
          <Tabs
            label="Period"
            items={Object.entries(BYS).map(([by, label]) => ({ href: to(by as By), label, current: by === asked.by }))}
          />
          <div className="flex items-center gap-3 max-md:flex-wrap">
            {arrow("Previous", beside.previous, ChevronLeft)}
            <PickerForm key={p.by + p.key}>
              <input type="hidden" name="institution" value={of.id} />
              <input type="hidden" name="by" value={p.by} />
              {p.by === "day" ? (
                <DateField
                  name="on"
                  aria-label="Day"
                  defaultValue={p.key}
                  min={of.goLive}
                  max={now}
                  className="w-auto"
                />
              ) : (
                <Select name="on" aria-label={BYS[p.by]} defaultValue={p.key} className="w-auto">
                  {periodsOf(p.by, calendar).map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              )}
            </PickerForm>
            {arrow("Next", beside.next, ChevronRight)}
            <State closed={s.closed} />
            {s.difference !== 0 && <Badge role="danger">{`Difference ${formatFils(s.difference)}`}</Badge>}
          </div>
        </div>
        <SheetTable title={p.title} sheet={s} />
      </Section>

      {p.by === "day" ? (
        <Transactions
          key={p.key}
          rows={listed}
          show={asked.show}
          print={print("transactions", { on: p.key })}
          entries={`/accounts/entries?institution=${of.id}&month=${p.key.slice(0, 7)}`}
        />
      ) : (
        <>
          <Result result={s.result!} />
          <Summary of={s} by={p.by} to={to} />
        </>
      )}
      <Balances
        closing={s.closing}
        of={parts}
        update={open ? (account) => `${here}&${new URLSearchParams({ update: account })}` : undefined}
      />
      {changing?.setAside && (
        <SetAsideDialog
          institutionId={of.id}
          label={changing.label}
          fils={changing.fils}
          account={changing.setAside.account}
          note={changing.setAside.note}
          day={p.key}
          today={now}
          closeHref={here}
        />
      )}
      <div className="grid items-start gap-x-8 gap-y-6 xl:grid-cols-2">
        <Unpaid title="Other receivables" who="Customer" doc="Invoice" items={under.receivables} />
        <Unpaid title="Payables" who="Supplier" doc="Bill" items={under.payables} />
      </div>
      {fees && <FeesDue of={fees} on={p.to} />}
      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
        <Section title="Income by payment mode">
          <Table
            label="Income by payment mode"
            testId="modes"
            rows={s.modes}
            rowId={(m) => m.mode}
            empty={null}
            columns={[
              { key: "mode", header: "Mode", cell: (m) => m.mode },
              { key: "count", header: "Count", type: "numeric", cell: (m) => m.count },
              { key: "amount", header: "Amount", type: "fils", cell: (m) => m.fils },
            ]}
            totals={{
              mode: "Total",
              count: s.modes.reduce((n, m) => n + m.count, 0),
              amount: <Money value={s.modes.reduce((n, m) => n + m.fils, 0)} bare fils />,
            }}
          />
        </Section>
        <div className="grid gap-6">
          <Section
            title="VAT"
            actions={
              <Link
                href={`/accounts/add?${new URLSearchParams({ institution: of.id, form: settling.form })}`}
                className={buttonVariants({ variant: "link" })}
              >
                {settling.label}
              </Link>
            }
          >
            <Table
              label="VAT"
              testId="vat"
              hideHeader
              rows={[
                { label: "VAT receivable", fils: under.vat.receivable },
                { label: "VAT payable", fils: under.vat.payable },
              ]}
              rowId={(r) => r.label}
              empty={null}
              columns={[
                { key: "vat", header: "VAT", cell: (r) => r.label },
                { key: "amount", header: "Amount", type: "fils", cell: (r) => r.fils },
              ]}
              totals={{
                vat: net > 0 ? "Net VAT receivable" : "Net VAT payable",
                amount: <Money value={Math.abs(net)} bare fils />,
              }}
            />
          </Section>
          <Tasks of={[of]} />
        </div>
      </div>
      <Section title="Income and expenses" testId="chart-months" hint={<Aside>{under.year.label}</Aside>}>
        <ChartColumns
          label="Income and expenses"
          head={["Month", "Income", "Expenses"]}
          empty="No entries"
          legend={[
            { tone: "purple", label: "Income" },
            { tone: "neutral", label: "Expenses" },
          ]}
          columns={under.months.map((m) => ({
            label: formatMonth(m.month).slice(0, 3),
            short: formatMonth(m.month).charAt(0),
            name: formatMonth(m.month),
            value: Math.round(m.income / 100),
            text: formatFils(m.income),
            second: { value: Math.round(m.expenses / 100), text: formatFils(m.expenses), tone: "neutral" },
          }))}
        />
      </Section>
    </>
  );
}

/** The profit and loss of a time longer than a day: what the whole of it came to. */
function Result({ result }: { result: Report }) {
  const { income, expenses, net } = sidesOf(result);
  return (
    <Section title="Profit and loss">
      <div className="grid items-start gap-x-8 gap-y-2 lg:grid-cols-2">
        <Statement label="Income" rows={income} />
        <Statement label="Expenses" rows={expenses} />
      </div>
      <p
        data-testid="net"
        className="mt-4 flex min-h-11 items-center justify-between border-y-2 border-primary px-3 text-base font-semibold text-brand-deep max-md:px-0"
      >
        <span>{net < 0 ? "Net loss" : "Net profit"}</span>
        <Money value={net} bare fils />
      </p>
    </Section>
  );
}

/** The days of a month on which something moved, or the months of a longer time; each opens its own sheet. */
function Summary({ of: s, by, to }: { of: Of; by: Period["by"]; to: (by: By, on: string) => string }) {
  const daily = by === "month";
  const money = (fils: number) => <Money value={fils} bare fils />;
  return (
    <Section title={daily ? "Daily summary" : "Monthly summary"}>
      <Table
        label={daily ? "Daily summary" : "Monthly summary"}
        testId="summary"
        caption="Amounts in AED"
        rows={s.parts}
        rowId={(x) => x.key}
        empty={<p className="px-3 py-2 text-sm text-muted-foreground">None</p>}
        columns={[
          {
            key: "name",
            header: daily ? "Date" : "Month",
            type: "date",
            phone: "title",
            cell: (x) => (
              <Link prefetch={false} href={to(daily ? "day" : "month", x.key)} className={ROW_LINK}>
                {daily ? formatDate(x.key) : formatMonth(x.key)}
              </Link>
            ),
          },
          { key: "opening", header: "Opening", type: "numeric", cell: (x) => money(x.opening) },
          { key: "income", header: "Income", type: "numeric", cell: (x) => money(x.income) },
          { key: "expenses", header: "Expenses", type: "numeric", cell: (x) => money(x.expenses) },
          { key: "other", header: "Other transactions", type: "numeric", cell: (x) => money(x.other) },
          {
            key: "closing",
            header: "Closing",
            type: "numeric",
            shaded: true,
            phone: "end",
            cell: (x) => money(x.closing),
          },
          {
            key: "state",
            header: "Status",
            type: "status",
            phone: "hidden",
            cell: (x) => <State closed={x.closed} />,
          },
        ]}
        totals={{
          name: "Total",
          opening: money(total(s.opening)),
          income: money(total(s.rows.income)),
          expenses: money(0 - total(s.rows.expenses)),
          other: money(total(s.rows.other)),
          closing: money(total(s.closing)),
        }}
      />
    </Section>
  );
}

/** What was open on the sheet's last day, the oldest first. */
function Unpaid({ title, who, doc, items }: { title: string; who: string; doc: string; items: Owed[] }) {
  return (
    <Section title={title}>
      <Table
        label={title}
        testId={title === "Payables" ? "payables" : "receivables"}
        phone="list"
        rows={items}
        rowId={(o) => o.item}
        empty={<p className="px-3 py-2 text-sm text-muted-foreground">None</p>}
        columns={[
          { key: "who", header: who, phone: "title", cell: (o) => o.who ?? o.what },
          {
            key: "no",
            header: `${doc} no.`,
            phone: "pair",
            cell: (o) => o.reference && <span className="whitespace-nowrap">{o.reference}</span>,
          },
          {
            key: "date",
            header: `${doc} date`,
            type: "date",
            phone: "pair",
            cell: (o) => <DateText value={o.openedOn} />,
          },
          {
            key: "due",
            header: "Due date",
            type: "date",
            phone: "pair",
            cell: (o) => o.dueOn && <DateText value={o.dueOn} />,
          },
          { key: "amount", header: "Amount", type: "fils", phone: "end", cell: (o) => Math.abs(o.fils) },
        ]}
        totals={{
          who: "Total",
          amount: <Money value={items.reduce((t, o) => t + Math.abs(o.fils), 0)} bare fils />,
        }}
      />
    </Section>
  );
}
