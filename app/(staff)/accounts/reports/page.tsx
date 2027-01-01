import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Statement } from "@/components/books/Statement";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { ExportMenu } from "@/components/ui/export-menu";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";
import { differenceText } from "@/lib/books/day";
import { BASES, ON_A_DAY, REPORTS, TICKS, type Report, type ReportName, type ReportRow } from "@/lib/books/reports";
import { today } from "@/lib/db/applications";
import { closedDays, reportOf, type ClosedDay } from "@/lib/db/books/reports";
import { ALL, firstDay, reportScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { parseReportQuery, WITHOUT } from "@/lib/validators/books";

/** What the first column of each report lists; of a balance sheet, its first part. */
const LISTED: Record<Exclude<ReportName, "day-close-history">, string> = {
  "profit-and-loss": "Category",
  "trial-balance": "Account",
  "balance-sheet": "Assets",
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
            <>Accounts not started</>
          )}
        </EmptyState>
      </Page>
    );

  const asked = parseReportQuery(q, today(), of);
  const { report, from, to, on, basis, withoutVat, tick } = asked;
  // the profit and loss's own, kept while another report is open
  const own = { ...(basis === "invoice" && { basis }), ...(withoutVat && { vat: WITHOUT }), ...(tick && { tick }) };
  const days = { institution: together ? ALL : one.id, from, to, on, ...own };
  const query = (name: ReportName) => new URLSearchParams({ ...days, report: name });
  const figures = report === "day-close-history" ? null : await reportOf(db(), report, of, asked);
  const hint = ON_A_DAY.includes(report) ? (
    <DateText value={on} />
  ) : (
    report === "profit-and-loss" && `By ${BASES[basis].toLowerCase()}`
  );

  return (
    <Page template="list">
      <BooksHeader
        {...header}
        keep={{
          report,
          ...(ON_A_DAY.includes(report) ? { from, to } : { on }),
          ...(report !== "profit-and-loss" && own),
        }}
        pick={
          ON_A_DAY.includes(report) ? (
            <Field label="Date">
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
                  <Field label="Basis">
                    <Select name="basis" defaultValue={basis} className="w-auto">
                      {Object.entries(BASES).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="VAT">
                    <Select name="vat" defaultValue={withoutVat ? WITHOUT : ""} className="w-auto">
                      <option value="">Included</option>
                      <option value={WITHOUT}>Excluded</option>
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
        hint={hint && <span className="text-sm text-muted-foreground">{hint}</span>}
        // amounts stand near their names, unless there are many columns of them
        className={figures && figures.columns.length <= 2 ? "max-w-[880px]" : undefined}
        actions={<ExportMenu href={`/api/books/${report}/export?${new URLSearchParams(days)}`} />}
      >
        {report === "day-close-history" || !figures ? (
          <ClosedDays days={await closedDays(db(), of, asked)} together={of.length > 1} />
        ) : (
          <Figures report={report} {...figures} />
        )}
      </Section>
    </Page>
  );
}

/** A report's rows as one statement; a balance sheet's as two, its assets, then its liabilities and equity. */
function Figures({ report, columns, rows }: Report & { report: keyof typeof LISTED }) {
  const assets = rows.findIndex((r) => r.total === "report") + 1;
  const parts: [head: string, rows: ReportRow[]][] =
    report === "balance-sheet"
      ? [
          ["Assets", rows.slice(0, assets)],
          ["Liabilities and equity", rows.slice(assets)],
        ]
      : [[LISTED[report], rows]];
  return (
    <div data-testid="report" className="grid gap-5">
      {parts.map(([head, part]) => (
        <Statement
          key={head}
          label={parts.length > 1 ? head : REPORTS[report]}
          head={head}
          // the VAT summary of one month keeps the month over its column
          columns={columns.length > 1 || report === "vat-summary" ? columns : ["Amount"]}
          rows={part}
        />
      ))}
    </div>
  );
}

function ClosedDays({ days, together }: { days: ClosedDay[]; together: boolean }) {
  return (
    <Table
      label={REPORTS["day-close-history"]}
      testId="report"
      rows={days}
      rowId={(d) => d.id}
      empty={<EmptyState centered>No closed days</EmptyState>}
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
