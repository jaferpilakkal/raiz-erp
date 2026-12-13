import Link from "next/link";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
import { ChartBar } from "@/components/ui/chart-bar";
import { ChartCard } from "@/components/ui/chart-card";
import { ChartColumns } from "@/components/ui/chart-columns";
import { ChartRing } from "@/components/ui/chart-ring";
import type { ChartTone } from "@/components/ui/chart-tone";
import { Flags } from "@/components/ui/flags";
import { ArrowDown } from "lucide-react";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { parseFilters } from "@/lib/applications/filters";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { may, rolesOf, roleText } from "@/lib/authz";
import { percents, sharePercent } from "@/lib/charts";
import { DASHBOARD_SCOPE, listApplications } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { MODE_LABEL, PAYMENT_MODES } from "@/lib/db/payments";
import { formatAdmissionType, formatGrade, formatMoney, formatYear, oldestNote } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";

// a figure: a label, its value (a count) and under it what it is of; always one line tall, so the tiles stay the same
// height with or without context
const Kpi = ({ label, value, note, testId }: { label: string; value: number; note?: string; testId?: string }) => (
  <div className="flex flex-col rounded-lg border bg-card px-4 py-4" data-testid={testId}>
    <div className="text-sm text-muted-foreground">{label}</div>
    <div data-value className="tnum mt-1 text-2xl font-semibold">
      {value}
    </div>
    <div className="min-h-4 text-xs text-muted-foreground">{note}</div>
  </div>
);

const card = "rounded-lg border bg-card";
const cardTitle = "px-4 py-3 text-base font-semibold";
// a list of counts: a line between rows, the number right-aligned
const facts = "divide-y border-t px-4 text-sm";
const Fact = ({ label, n }: { label: string; n: ReactNode }) => (
  <div className="flex justify-between gap-4 py-3">
    <dt>{label}</dt>
    <dd className="tnum font-semibold">{n}</dd>
  </div>
);

// a fee card's headline: the figure, and under it what it counts
const Figure = ({ amount, count: n, note }: { amount?: number; count?: number; note: string }) => (
  <div className="px-4 pb-4">
    <div data-value className="tnum text-2xl font-semibold">
      {amount !== undefined ? formatMoney(amount) : n}
    </div>
    <div className="text-xs text-muted-foreground" data-testid="figure-note">
      {note}
    </div>
  </div>
);
const cardLink = "border-t px-4 py-3 text-sm";
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const sectionTitle = "-mb-2 text-sm font-semibold text-muted-foreground";

const QUEUE = 20; // the awaiting list shows this many, oldest first, and says so when there are more

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  // every institution a figure here can come from: an officer of one who reads fees at another chooses between both
  const institutions = await visibleInstitutions(user, DASHBOARD_SCOPE);
  const multi = institutions.length > 1;
  // the drawn institution filter is only for someone with more than one institution; an unknown id means all of them
  const wanted = parseFilters(await searchParams).institutionId;
  const institutionId = multi && institutions.some((i) => i.id === wanted) ? wanted : undefined;
  const f = { institutionId };
  const canReview = may(user, "application.review");
  const [data, queue] = await Promise.all([
    dashboardData(user, f),
    canReview ? listApplications(user, { ...f, status: "submitted" }, { oldestFirst: true, limit: QUEUE }) : [],
  ]);
  // each person gets the parts of their role: admissions for roles that review or allocate, fees for roles that read fees
  const fees = data?.fees ?? null;
  const showAdmissions = !!data?.admissions;
  const choices: [id: string | undefined, label: string][] = [
    [undefined, institutions.map((i) => i.name).join(" + ")],
    ...institutions.map((i): [string, string] => [i.id, i.name]),
  ];
  // a link into another list keeps the chosen institution
  const query = (...parts: string[]) => {
    const q = [...parts, institutionId ? `institution=${institutionId}` : ""].filter(Boolean).join("&");
    return q ? `?${q}` : "";
  };
  // an institution's colour in the grade chart: the first one purple, the next green (a legend names them)
  const names = [...new Set((data?.grades ?? []).map((g) => g.institutionName))];
  const toneOf = (name: string): ChartTone => (names.indexOf(name) === 0 ? "purple" : "green");
  const counts = data?.counts;
  const forms = counts?.all ?? 0;
  const approved = data?.pastApproval ?? 0;
  const collectedPercent = fees ? percents([fees.year.collected, fees.year.pending, fees.year.notYetDue])[0]! : 0;
  const formShare = (n: number) => (forms > 0 ? `${sharePercent(n, forms)}% of ${count(forms, "form")}` : undefined);
  const gradeLabel = (grade: string, institution: string, both: boolean) =>
    both ? `${formatGrade(grade)}, ${institution}` : formatGrade(grade);
  return (
    <Page template="dashboard" data-testid="dashboard-shell" data-role={rolesOf(user).join(" ")} className="grid gap-5">
      <PageHeader
        title="Dashboard"
        meta={
          <div data-testid="dashboard-institutions">
            {institutions.length ? (
              <MetaList>
                {`Signed in as ${roleText(user)}`}
                {!multi && institutions[0]?.name}
              </MetaList>
            ) : (
              <MetaList>
                {`Signed in as ${roleText(user)}`}
                No institution assigned yet
              </MetaList>
            )}
          </div>
        }
      />
      {data && counts && (
        <>
          {multi && (
            <ScopeBar label="Scope">
              <Tabs
                label="Institution"
                testId="institution-filter"
                items={choices.map(([id, label]) => ({
                  href: id ? `/dashboard?institution=${id}` : "/dashboard",
                  label,
                  current: id === institutionId,
                }))}
              />
            </ScopeBar>
          )}
          {showAdmissions && (
            <>
              <h2 className={sectionTitle}>Admissions {formatYear(data.year, { ay: true })}</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi
                  label="Awaiting approval"
                  value={counts.submitted}
                  note={data.oldestDays === null ? undefined : oldestNote(data.oldestDays)}
                />
                <Kpi label="Needs info" value={counts.needs_info} note={formShare(counts.needs_info)} />
                <Kpi
                  label="Awaiting division"
                  value={counts.approved}
                  note={formShare(counts.approved)}
                  testId="kpi-approved"
                />
                <Kpi label="Enrolled" value={counts.enrolled} note={formShare(counts.enrolled)} testId="kpi-enrolled" />
              </div>
            </>
          )}
          {fees && (
            <>
              <h2 className={sectionTitle}>Fees {formatYear(data.year, { ay: true })}</h2>
              <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="fee-figures">
                <div className={card} data-testid="collected-year">
                  <h2 className={cardTitle}>Collected this year</h2>
                  <Figure
                    amount={fees.year.collected}
                    note={
                      fees.year.total > 0
                        ? `${collectedPercent}% of ${formatMoney(fees.year.total)}`
                        : "No fees set yet"
                    }
                  />
                </div>
                <div className={card} data-testid="pending-now">
                  <h2 className={cardTitle}>Pending now</h2>
                  <Figure amount={fees.pendingNow.amount} note={count(fees.pendingNow.students, "student")} />
                  <p className={cardLink}>
                    <Link
                      prefetch={false}
                      href={`/fee-collection${query("payment=pending")}`}
                      className={buttonVariants({ variant: "link" })}
                    >
                      Call list: students with fees pending
                      <LinkPending />
                    </Link>
                  </p>
                </div>
                {fees.today && (
                  <div className={card} data-testid="today-collection">
                    <h2 className={cardTitle}>Today’s collection</h2>
                    <Figure amount={fees.today.received} note={count(fees.today.receipts, "receipt")} />
                    {fees.today.received > 0 && (
                      <dl className={facts}>
                        {PAYMENT_MODES.filter((m) => fees.today!.byMode[m] > 0).map((m) => (
                          <Fact key={m} label={MODE_LABEL[m]} n={formatMoney(fees.today!.byMode[m])} />
                        ))}
                      </dl>
                    )}
                    {fees.today.refunds > 0 && (
                      <dl className={facts} data-testid="today-net">
                        <Fact label="Refunds today" n={formatMoney(-fees.today.refunds)} />
                        <Fact label="Net" n={formatMoney(fees.today.net)} />
                      </dl>
                    )}
                    <p className={cardLink}>
                      <Link
                        prefetch={false}
                        href={`/fee-collection/payments${query()}`}
                        className={buttonVariants({ variant: "link" })}
                      >
                        Today in the payments log
                        <LinkPending />
                      </Link>
                    </p>
                  </div>
                )}
                {fees.refundRequests !== null && (
                  <div className={card} data-testid="refund-requests-waiting">
                    <h2 className={cardTitle}>Refund requests waiting</h2>
                    <Figure
                      count={fees.refundRequests}
                      note={fees.refundRequests === 0 ? "Nothing to decide" : "Waiting for a decision"}
                    />
                    <p className={cardLink}>
                      <Link
                        prefetch={false}
                        href="/fee-collection/refund-requests"
                        className={buttonVariants({ variant: "link" })}
                      >
                        Refund requests
                        <LinkPending />
                      </Link>
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
          <div className="grid gap-5 lg:grid-cols-2" data-testid="charts">
            {showAdmissions && (
              <ChartCard title="Admissions this year" note="Share of all forms submitted" testId="chart-admissions">
                <ChartBar
                  label="Admissions this year"
                  total={forms}
                  empty="No forms have been submitted this year."
                  items={[
                    { label: "Submitted", value: forms },
                    { label: "Approved", value: approved },
                    { label: "Enrolled", value: counts.enrolled, tone: "success" },
                    { label: "Needs info", value: counts.needs_info, tone: "warning" },
                    { label: "Rejected", value: counts.rejected, tone: "danger" },
                  ]}
                />
              </ChartCard>
            )}
            {showAdmissions && (
              <ChartCard title="Students by grade" note="Enrolled this year" testId="chart-grades">
                <ChartBar
                  label="Students by grade"
                  empty="No students are enrolled yet."
                  legend={names.length > 1 ? names.map((n) => ({ tone: toneOf(n), label: n })) : undefined}
                  items={data.grades.map((g) => ({
                    label: gradeLabel(g.gradeName, g.institutionName, names.length > 1),
                    value: g.n,
                    tone: toneOf(g.institutionName),
                  }))}
                />
              </ChartCard>
            )}
            {fees && (
              <ChartCard title="The year’s fees" note="Every fee plan of the year" testId="chart-fees">
                <ChartRing
                  label="The year’s fees"
                  empty="No fees are set for this year yet."
                  center={{ value: `${collectedPercent}%`, note: "collected" }}
                  segments={[
                    {
                      label: "Collected",
                      value: fees.year.collected,
                      text: formatMoney(fees.year.collected),
                      tone: "success",
                    },
                    {
                      label: "Pending",
                      value: fees.year.pending,
                      text: formatMoney(fees.year.pending),
                      tone: "warning",
                    },
                    {
                      label: "Not yet due",
                      value: fees.year.notYetDue,
                      text: formatMoney(fees.year.notYetDue),
                      tone: "neutral",
                    },
                  ]}
                />
              </ChartCard>
            )}
            {fees && (
              <ChartCard
                title="Money received by month"
                note="April to March, net of refunds; money before or after has its own column"
                testId="chart-months"
              >
                <ChartColumns
                  label="Money received by month"
                  empty="No money has been received this year."
                  columns={fees.byMonth.map((m) => {
                    // money dated before or after the year's twelve months has a column of its own, two words long
                    const outside = /^(Before|After) /.exec(m.label)?.[1];
                    return {
                      label: m.label,
                      short: outside ? (outside === "Before" ? "<" : ">") : m.label.charAt(0),
                      wide: !!outside,
                      value: m.amount,
                      text: formatMoney(m.amount),
                    };
                  })}
                />
              </ChartCard>
            )}
            {fees && (
              <ChartCard title="Payments by method" note="Money received this year" testId="chart-methods">
                <ChartBar
                  label="Payments by method"
                  empty="No payments have been received this year."
                  items={fees.byMode.map((m) => ({
                    label: MODE_LABEL[m.mode],
                    value: m.amount,
                    text: formatMoney(m.amount),
                  }))}
                />
              </ChartCard>
            )}
            {fees && (
              <ChartCard
                title="Pending by grade"
                note="Due and unpaid; a grade opens its call list"
                testId="chart-pending"
              >
                <ChartBar
                  label="Pending by grade"
                  empty="Nothing is pending."
                  items={fees.pendingByGrade.map((g) => ({
                    label: gradeLabel(g.gradeName, g.institutionName, multi),
                    value: g.amount,
                    text: formatMoney(g.amount),
                    tone: "warning",
                    href: `/fee-collection${query("payment=pending", `grade=${g.gradeId}`, institutionId ? "" : `institution=${g.institutionId}`)}`,
                  }))}
                />
              </ChartCard>
            )}
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-3">
            {canReview && (
              <div className={`${card} overflow-hidden lg:col-span-2`} data-testid="awaiting">
                <h2 className={cardTitle}>Awaiting approval</h2>
                <ScrollBox className="overflow-x-auto border-t px-3 py-3">
                  <Table
                    label="Awaiting approval"
                    rows={queue}
                    rowId={(r) => r.id}
                    empty={<EmptyState centered>Nothing is waiting for approval.</EmptyState>}
                    columns={[
                      {
                        key: "student",
                        header: "Student",
                        hint: (
                          <span className="inline-flex items-center text-muted-foreground">
                            <ArrowDown className="size-3" aria-hidden="true" />
                            <span className="sr-only">Oldest first</span>
                          </span>
                        ),
                        cell: (r) => (
                          <Link prefetch={false} href={`/applications/${r.id}`} className={ROW_LINK}>
                            {r.studentName}
                            <LinkPending />
                          </Link>
                        ),
                      },
                      ...(multi
                        ? [
                            {
                              key: "institution",
                              header: "Institution",
                              cell: (r: (typeof queue)[number]) => <InstitutionName name={r.institutionName} />,
                            },
                          ]
                        : []),
                      {
                        key: "type",
                        header: "Type",
                        cell: (r) => formatAdmissionType(r.admissionType, { short: true }),
                      },
                      {
                        key: "grade",
                        header: "Grade",
                        cell: (r) => <span className="whitespace-nowrap">{formatGrade(r.gradeName)}</span>,
                      },
                      { key: "flags", header: "Flags", cell: (r) => <Flags flags={r.flags} /> },
                    ]}
                  />
                </ScrollBox>
                {counts.submitted > queue.length && (
                  <p
                    className="flex flex-wrap items-center gap-x-3 border-t px-4 py-3 text-sm text-muted-foreground"
                    data-testid="awaiting-more"
                  >
                    <span>
                      {queue.length} of {counts.submitted} shown
                    </span>
                    <Link
                      prefetch={false}
                      href={`/submissions${query("status=submitted")}`}
                      className={buttonVariants({ variant: "link" })}
                    >
                      All forms awaiting approval
                      <LinkPending />
                    </Link>
                  </p>
                )}
              </div>
            )}
            {showAdmissions && (
              <div className={card}>
                <h2 className={cardTitle}>This intake</h2>
                <dl className={facts}>
                  <Fact label="New admissions" n={data.intake.newCount} />
                  <Fact label="Re-registrations" n={data.intake.rereg} />
                  <Fact label="Sibling claims to verify" n={data.intake.siblingClaims} />
                  <Fact label="Transport opted in" n={data.intake.transport} />
                </dl>
              </div>
            )}
            {fees && (
              <div className={`${card} overflow-hidden lg:col-span-3`} data-testid="owing">
                <h2 className={cardTitle}>Students owing most</h2>
                <ScrollBox className="overflow-x-auto border-t px-3 py-3">
                  <Table
                    label="Students owing most"
                    rows={fees.topOwing}
                    rowId={(r) => r.enrolmentId}
                    empty={<EmptyState centered>Nobody owes a fee that is due.</EmptyState>}
                    columns={[
                      {
                        key: "student",
                        header: "Student",
                        cell: (r) => (
                          <Link prefetch={false} href={`/fee-collection/${r.enrolmentId}`} className={ROW_LINK}>
                            {r.studentName}
                            <LinkPending />
                          </Link>
                        ),
                      },
                      ...(multi
                        ? [
                            {
                              key: "institution",
                              header: "Institution",
                              cell: (r: (typeof fees.topOwing)[number]) => <InstitutionName name={r.institutionName} />,
                            },
                          ]
                        : []),
                      {
                        key: "grade",
                        header: "Grade",
                        cell: (r) => <span className="whitespace-nowrap">{formatGrade(r.gradeName)}</span>,
                      },
                      { key: "pending", header: "Pending", type: "money" as const, cell: (r) => r.pending },
                    ]}
                  />
                </ScrollBox>
              </div>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
