import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";
import { differenceText } from "@/lib/books/day";
import { ON_A_DAY, REPORTS, TICKS, type Report, type ReportName, type ReportRow } from "@/lib/books/reports";
import { today } from "@/lib/db/applications";
import { closedDays, reportOf, type ClosedDay } from "@/lib/db/books/reports";
import { ALL, firstDay, reportScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { parseReportQuery, WITHOUT } from "@/lib/validators/books";

/** What the first column of each report lists. */
const LISTED: Record<Exclude<ReportName, "day-close-history">, string> = {
  "profit-and-loss": "Category",
  "trial-balance": "Account",
  "balance-sheet": "Part",
  "vat-summary": "VAT",
};

/** A9, Reports: the books read five ways, for any days, each with its Export. */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await reportScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { all, one, of, together } = scope;
  const header = { title: "Reports", all, one, together };
  if (!of.length || firstDay(of) > today())
    return (
      <Page template="list">
        <BooksHeader {...header} keep={typeof q.report === "string" ? { report: q.report } : {}} />
        <EmptyState>
          {of.length ? (
            <>
              Accounts starts here on <DateText value={firstDay(of)} />.
            </>
          ) : (
            <>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</>
          )}
        </EmptyState>
      </Page>
    );

  const asked = parseReportQuery(q, today(), of);
  const { report, from, to, on, withoutVat, tick } = asked;
  // the profit and loss's two, kept while another report is open
  const vat = { ...(withoutVat && { vat: WITHOUT }), ...(tick && { tick }) };
  const days = { institution: together ? ALL : one.id, from, to, on, ...vat };
  const query = (name: ReportName) => new URLSearchParams({ ...days, report: name });

  return (
    <Page template="list">
      <BooksHeader
        {...header}
        keep={{
          report,
          ...(ON_A_DAY.includes(report) ? { from, to } : { on }),
          ...(report !== "profit-and-loss" && vat),
        }}
        pick={
          ON_A_DAY.includes(report) ? (
            <Field label="On">
              <DateField name="on" defaultValue={on} min={firstDay(of)} max={today()} />
            </Field>
          ) : (
            <>
              <Field label="From">
                <DateField name="from" defaultValue={from} min={firstDay(of)} max={today()} />
              </Field>
              <Field label="To">
                <DateField name="to" defaultValue={to} min={firstDay(of)} max={today()} />
              </Field>
              {report === "profit-and-loss" && (
                <>
                  <Field label="Figures">
                    <Select name="vat" defaultValue={withoutVat ? WITHOUT : ""} className="w-auto">
                      <option value="">Including VAT</option>
                      <option value={WITHOUT}>Without VAT</option>
                    </Select>
                  </Field>
                  <Field label="VAT on the expense">
                    <Select name="tick" defaultValue={tick ?? ""} className="w-auto">
                      <option value="">All</option>
                      {Object.entries(TICKS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </>
              )}
            </>
          )
        }
      />
      <Tabs
        label="Reports"
        className="mb-5"
        items={(Object.keys(REPORTS) as ReportName[]).map((name) => ({
          href: `/accounts/reports?${query(name)}`,
          label: REPORTS[name],
          current: name === report,
        }))}
      />
      <Section
        title={REPORTS[report]}
        actions={<ExportMenu href={`/api/books/${report}/export?${new URLSearchParams(days)}`} />}
      >
        {report === "day-close-history" ? (
          <ClosedDays days={await closedDays(db(), of, asked)} together={of.length > 1} />
        ) : (
          <Figures report={report} {...await reportOf(db(), report, of, asked)} />
        )}
      </Section>
    </Page>
  );
}

function Figures({ report, columns, rows }: Report & { report: keyof typeof LISTED }) {
  // a month each and their sum: a phone shows the sum, and the months once they are asked for
  const summed = columns.length > 2 && columns.at(-1) === "Total";
  const strong = (r: ReportRow) => (r.total ? "font-semibold" : r.small ? "text-xs text-muted-foreground" : undefined);
  return (
    <Table
      label={REPORTS[report]}
      testId="report"
      caption="Amounts in AED"
      tiles={summed ? "Show each month" : undefined}
      rows={rows}
      rowId={(r) => r.label}
      empty={null}
      columns={[
        { key: "label", header: LISTED[report], cell: (r) => <span className={strong(r)}>{r.label}</span> },
        ...columns.map((header, i): Column<ReportRow> => ({
          key: header,
          header,
          phone: !summed ? undefined : i === columns.length - 1 ? "end" : "more",
          type: "numeric",
          // a side or a column with nothing to say stays blank, as the outside accountant is used to
          cell: (r) => r.text?.[i] ?? (r.fils[i] !== null && <span className={strong(r)}><Money value={r.fils[i]} bare fils /></span>), // prettier-ignore
        })),
      ]}
    />
  );
}

function ClosedDays({ days, together }: { days: ClosedDay[]; together: boolean }) {
  return (
    <Table
      label={REPORTS["day-close-history"]}
      testId="report"
      rows={days}
      rowId={(d) => d.id}
      empty={<EmptyState centered>No day closed in these dates.</EmptyState>}
      columns={[
        { key: "day", header: "Day", type: "date", cell: (d) => <DateText value={d.day} /> },
        ...(together
          ? [
              {
                key: "institution",
                header: "Institution",
                phone: "line" as const,
                cell: (d: ClosedDay) => <InstitutionName name={d.institution} />,
              },
            ]
          : []),
        { key: "closedBy", header: "Closed by", cell: (d) => d.closedBy },
        {
          key: "difference",
          header: "Difference",
          cell: (d) =>
            d.differences.length
              ? d.differences.map((b) => <p key={b.box}>{`${b.box}: ${differenceText(b.fils)}`}</p>)
              : differenceText(0),
        },
        {
          key: "reason",
          header: "Reason",
          cell: (d) => d.differences.map((b) => <p key={b.box}>{b.reason}</p>),
        },
      ]}
    />
  );
}
