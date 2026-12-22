import Link from "next/link";
import { APPRAISAL_COLUMNS } from "@/components/hr/appraisals";
import { WARNING_COLUMNS } from "@/components/hr/warnings";
import { LinkPending } from "@/components/LinkPending";
import { OpenCircular, SENDER } from "@/components/teachers/circulars";
import { Badge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { type Column, ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { roleText } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { appraisalsOf, warningsOf } from "@/lib/db/hr/appraisals";
import { holidaysOf, leavesOf } from "@/lib/db/hr/leave";
import { personSlips } from "@/lib/db/hr/salaries";
import { staffRecord } from "@/lib/db/hr/staff";
import { hrYears } from "@/lib/db/hr/years";
import { myCirculars } from "@/lib/db/teachers/circulars";
import { myTeacherRemarks } from "@/lib/db/teachers/remarks";
import { formatDate, formatMonth } from "@/lib/format";
import { periodText } from "@/lib/hr/appraisal";
import { daysText, leaveTotals } from "@/lib/hr/days";
import { leaveKind, leaveState } from "@/lib/teachers/labels";

type Slip = Awaited<ReturnType<typeof personSlips>>[number];
const SLIP_COLUMNS: Column<Slip>[] = [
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
];

/** Whose a list of slips is, beside its title. */
const At = ({ children }: { children: string }) => <span className="text-sm text-muted-foreground">{children}</span>;

/** H12, My page: what a staff member with a login sees about themselves. Nothing here can be changed. */
export default async function MyPage({ searchParams }: { searchParams: Promise<{ circular?: string | string[] }> }) {
  const user = await requireUser();
  const id = user.employmentId;
  const r = id ? await staffRecord(id) : null;
  if (!id || !r)
    return (
      <Page template="record" className="grid gap-8">
        <PageHeader title="My page" />
        <EmptyState centered>HR has not added your staff record yet.</EmptyState>
      </Page>
    );
  const { institutionId, joinedOn } = r.member;
  const { now: year } = await hrYears(institutionId, today());
  const [slips, earlier, leaves, holidays, appraisals, warnings, remarks, circulars, sp] = await Promise.all([
    personSlips(id),
    Promise.all(
      r.employments
        .filter((e) => e.joinedOn < joinedOn!)
        .map(async (e) => ({ ...e, slips: e.beforeRaiz ? [] : await personSlips(e.id) })),
    ),
    leavesOf(id, year),
    holidaysOf(institutionId, year),
    appraisalsOf(id),
    warningsOf(id),
    myTeacherRemarks(user, r.member.staffId),
    myCirculars(user),
    searchParams,
  ]);
  const opened = circulars?.rows.find((c) => c.id === sp.circular);
  const leave = leaveTotals(leaves, year, holidays);
  return (
    <Page template="record" className="grid gap-8">
      <PageHeader
        title="My page"
        meta={
          <MetaList>
            <InstitutionName name={r.institutionName} tone={r.institutionTone} />
            {user.fullName}
            {roleText(user)}
          </MetaList>
        }
      />
      <Section title="My salary slips" hint={<At>{`${r.institutionName}, since ${formatDate(joinedOn!)}`}</At>}>
        <Table
          label="My salary slips"
          caption="A slip appears once the salary is paid. It also comes by email."
          testId="my-slips"
          rows={slips.filter((s) => s.paidOn)}
          rowId={(s) => s.lineId}
          columns={SLIP_COLUMNS}
          empty={<EmptyState>None yet. A slip appears here, and comes by email, once the salary is paid.</EmptyState>}
        />
      </Section>
      {earlier.map((e) => (
        <Section
          key={e.id}
          title="Earlier employment"
          hint={<At>{`${e.institutionName}, ${formatDate(e.joinedOn)} to ${formatDate(e.lastDay!)}`}</At>}
        >
          <Table
            label={`My salary slips at ${e.institutionName}`}
            rows={e.slips.filter((s) => s.paidOn)}
            rowId={(s) => s.lineId}
            columns={SLIP_COLUMNS}
            empty={
              <EmptyState>
                {e.beforeRaiz ? "Before Raiz kept salaries, so it has no slips here." : "None paid yet."}
              </EmptyState>
            }
          />
        </Section>
      ))}
      <Section title={`My leave, ${formatMonth(year.startDate)} to ${formatMonth(year.endDate)}`}>
        <div className="grid gap-3">
          <DescriptionList
            inline
            items={[
              { label: "Days off", value: daysText(leave.off) },
              { label: "Paid", value: daysText(leave.paid) },
              { label: "Unpaid", value: daysText(leave.unpaid) },
              ...(leave.open ? [{ label: "To verify", value: daysText(leave.open) }] : []),
            ]}
          />
          {remarks && (
            <Table
              label="My leave"
              testId="my-leave"
              rows={leaves}
              rowId={(l) => `${l.from} ${l.to} ${l.half}`}
              empty={<EmptyState>No leave this year.</EmptyState>}
              columns={[
                { key: "from", header: "From", type: "date", cell: (l) => <DateText value={l.from} /> },
                { key: "to", header: "To", type: "date", cell: (l) => <DateText value={l.to} /> },
                // this year's share of it, as the totals above count it
                {
                  key: "days",
                  header: "Days",
                  type: "numeric",
                  cell: (l) => daysText(leaveTotals([l], year, holidays).off),
                },
                {
                  key: "kind",
                  header: "Kind",
                  type: "status",
                  cell: (l) => {
                    const k = leaveState(l.decision);
                    return <Badge role={k.role}>{l.long || l.half ? leaveKind(l) : k.label}</Badge>;
                  },
                },
              ]}
            />
          )}
        </div>
      </Section>
      {remarks && (
        <Section title="Remarks about me">
          {remarks.length ? (
            <ul className="grid gap-4 text-sm" data-testid="my-remarks">
              {remarks.map((m) => (
                <li key={m.id} className="grid justify-items-start gap-1">
                  <Badge role={m.kind === "appreciation" ? "success" : "neutral"}>
                    {m.kind === "appreciation" ? "Appreciation" : "Remark"}
                  </Badge>
                  <p className="max-w-prose whitespace-pre-line">{m.text}</p>
                  <span className="text-muted-foreground">
                    {formatDate(m.addedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }))}
                  </span>
                  {m.fileName && (
                    <a href={`/api/teacher-files/remark/${m.id}`} target="_blank" rel="noreferrer" className={ROW_LINK}>
                      {m.fileName}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>None.</EmptyState>
          )}
        </Section>
      )}
      {circulars && (
        <Section title="Circulars">
          {circulars.rows.length ? (
            <ul className="grid gap-4 text-sm" data-testid="my-circulars">
              {circulars.rows.map((c) => (
                <li key={c.id} className="grid justify-items-start gap-1">
                  <span className="flex flex-wrap items-center gap-3">
                    <Link href={`/my?circular=${c.id}`} scroll={false} prefetch={false} className={ROW_LINK}>
                      {c.title}
                      <LinkPending />
                    </Link>
                    {c.fresh && <Badge role="info">New</Badge>}
                  </span>
                  <span className="text-muted-foreground">
                    {[
                      SENDER[c.sender],
                      formatDate(c.postedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" })),
                      ...(circulars.several ? [c.institutionName] : []),
                    ].join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>None.</EmptyState>
          )}
        </Section>
      )}
      {opened && <OpenCircular key={opened.id} c={opened} />}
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
