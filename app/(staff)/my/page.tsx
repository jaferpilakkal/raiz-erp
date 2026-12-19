import { APPRAISAL_COLUMNS } from "@/components/hr/appraisals";
import { WARNING_COLUMNS } from "@/components/hr/warnings";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { roleText } from "@/lib/authz";
import { appraisalsOf, warningsOf } from "@/lib/db/hr/appraisals";
import { personSlips } from "@/lib/db/hr/salaries";
import { staffRecord } from "@/lib/db/hr/staff";
import { formatMonth } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";

/** H12, My page: what a staff member with a login sees about themselves. Nothing here can be changed. */
export default async function MyPage() {
  const user = await requireUser();
  const id = user.employmentId;
  if (!id)
    return (
      <Page template="record" className="grid gap-8">
        <PageHeader title="My page" />
        <EmptyState centered>HR has not added your staff record yet.</EmptyState>
      </Page>
    );
  const [r, slips, appraisals, warnings] = await Promise.all([
    staffRecord(id),
    personSlips(id),
    appraisalsOf(id),
    warningsOf(id),
  ]);
  return (
    <Page template="record" className="grid gap-8">
      <PageHeader
        title="My page"
        meta={
          <MetaList>
            {r && <InstitutionName name={r.institutionName} tone={r.institutionTone} />}
            {user.fullName}
            {roleText(user)}
          </MetaList>
        }
      />
      <Section title="My salary slips">
        <Table
          label="My salary slips"
          caption="A slip appears once the salary is paid. It also comes by email."
          testId="my-slips"
          rows={slips.filter((s) => s.paidOn)}
          rowId={(s) => s.lineId}
          columns={[
            { key: "month", header: "Month", type: "date", cell: (s) => formatMonth(s.month) },
            { key: "paid", header: "Paid on", type: "date", cell: (s) => <DateText value={s.paidOn} /> },
            { key: "net", header: "Net pay", type: "fils", cell: (s) => s.net },
            {
              key: "open",
              header: "",
              type: "actions",
              cell: (s) => (
                <a
                  href={`/api/salary-slips/${s.lineId}`}
                  target="_blank"
                  rel="noreferrer"
                  className={ROW_LINK}
                  aria-label={`Download the slip of ${formatMonth(s.month)}`}
                >
                  Download
                </a>
              ),
            },
          ]}
          empty={<EmptyState>None yet. A slip appears here, and comes by email, once the salary is paid.</EmptyState>}
        />
      </Section>
      <Section title="My appraisals">
        <Table
          label="My appraisals"
          testId="my-appraisals"
          rows={appraisals.filter((a) => a.state === "finished")}
          rowId={(a) => a.id}
          columns={[
            APPRAISAL_COLUMNS.period,
            APPRAISAL_COLUMNS.average,
            {
              key: "open",
              header: "",
              type: "actions",
              cell: (a) => (
                <a
                  href={`/api/appraisals/${a.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className={ROW_LINK}
                  aria-label={`Open the appraisal for ${periodText(a.from, a.to)}`}
                >
                  Open
                </a>
              ),
            },
          ]}
          empty={<EmptyState>None.</EmptyState>}
        />
      </Section>
      <Section title="My warnings">
        <Table
          label="My warnings"
          testId="my-warnings"
          rows={warnings}
          rowId={(w) => w.id}
          columns={WARNING_COLUMNS}
          empty={<EmptyState>None.</EmptyState>}
        />
      </Section>
    </Page>
  );
}
