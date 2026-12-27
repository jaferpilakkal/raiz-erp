import {
  Clock3,
  GraduationCap,
  MessageCircleQuestion,
  PiggyBank,
  Undo2,
  UsersRound,
  WalletMinimal,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { AcademicsToday } from "@/components/dashboard/AcademicsToday";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
import { ChartBar } from "@/components/ui/chart-bar";
import { ChartCard } from "@/components/ui/chart-card";
import { ChartColumns } from "@/components/ui/chart-columns";
import { ChartShare } from "@/components/ui/chart-share";
import { Figure, Figures, OwedTile, PAIRS } from "@/components/ui/figures";
import { Flags } from "@/components/ui/flags";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { parseFilters } from "@/lib/applications/filters";
import { MetaList } from "@/components/ui/meta-list";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { may, rolesOf } from "@/lib/authz";
import { percents, sharePercent } from "@/lib/charts";
import { listApplications, today } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { MODE_LABEL, PAYMENT_MODES } from "@/lib/db/payments";
import { DASHBOARDS, MENU_PAGE, type DashboardKey } from "@/lib/portals";
import { formatAdmissionType, formatDay, formatGrade, formatMoney, formatYears, oldestNote } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";
import { institutionTones } from "@/lib/db/institutions";
import { institutionTone } from "@/lib/institutions";

// a list of counts: a line between rows, the number right-aligned
const Fact = ({ label, n }: { label: string; n: ReactNode }) => (
  <div className="flex justify-between gap-4 py-2 max-md:flex-col-reverse max-md:justify-end max-md:gap-0 max-md:border-0 max-md:py-0">
    <dt className="max-md:text-muted-foreground">{label}</dt>
    <dd className="tnum font-semibold max-md:text-xl">{n}</dd>
  </div>
);
// what a figure is of; always one line tall, so a row of figures stays level with or without it
const Note = ({ children }: { children?: ReactNode }) => (
  <p className="min-h-4 text-xs text-muted-foreground" data-testid="figure-note">
    {children}
  </p>
);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const QUEUE = 6; // the awaiting list shows this many, oldest first, and links to the rest: the fees stay in view

export type DashboardParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The first page of Admission, Academics and Fee collection (ADR-052, N5): `portal` says which of the three, and each
 * shows what it is about. Admission: the forms' figures of the year, the list awaiting approval, this intake, the chart
 * of admissions. Academics: the figure "Awaiting division" and the students by grade. Fee collection: the fee figures,
 * the charts about money and who owes most. They are the parts of the one Dashboard there was, each moved as it was.
 */
export async function Dashboard({ portal, searchParams }: { portal: DashboardKey; searchParams: DashboardParams }) {
  const [user, sp] = await Promise.all([requireUser(), searchParams]);
  const { href: base, portal: portalName, right } = DASHBOARDS[portal];
  if (!may(user, right)) redirect(MENU_PAGE); // it sends on to where this login lands
  const [admission, academics] = [portal === "admission", portal === "academics"];
  // every institution a figure here can come from: those where the person holds this dashboard's right
  const institutions = await visibleInstitutions(user, right);
  const multi = institutions.length > 1;
  // the drawn institution filter is only for someone with more than one institution; an unknown id means all of them
  const wanted = parseFilters(sp).institutionId;
  const institutionId = multi && institutions.some((i) => i.id === wanted) ? wanted : undefined;
  const f = { institutionId };
  const [data, queue, tones] = await Promise.all([
    dashboardData(user, f, portal),
    admission
      ? listApplications(user, { ...f, status: "submitted" }, { oldestFirst: true, limit: QUEUE, currentYear: true })
      : [],
    institutionTones(user),
  ]);
  const fees = data?.fees ?? null; // Fee collection's dashboard alone has them
  const choices: [id: string | undefined, label: ReactNode][] = [
    [
      undefined,
      <Fragment key="all">
        <span className="max-md:hidden">{institutions.map((i) => i.name).join(" + ")}</span>
        <span className="md:hidden">{institutions.length === 2 ? "Both" : "All"}</span>
      </Fragment>,
    ],
    ...institutions.map((i): [string, string] => [i.id, i.name]),
  ];
  // a link into another list keeps the chosen institution
  const query = (...parts: string[]) => {
    const q = [...parts, institutionId ? `institution=${institutionId}` : ""].filter(Boolean).join("&");
    return q ? `?${q}` : "";
  };
  const names = [...new Set((data?.grades ?? []).map((g) => g.institutionName))];
  const counts = data?.counts;
  const forms = counts?.all ?? 0;
  const approved = data?.pastApproval ?? 0;
  const collectedPercent = fees ? percents([fees.year.collected, fees.year.pending, fees.year.notYetDue])[0]! : 0;
  const formShare = (n: number) => (forms > 0 ? `${sharePercent(n, forms)}% of ${count(forms, "form")}` : undefined);
  const gradeLabel = (grade: string, institution: string, both: boolean) =>
    both ? `${formatGrade(grade)}, ${institution}` : formatGrade(grade);
  const intake = data && admission && (
    <Section title="This intake">
      <dl className="divide-y text-sm max-md:grid max-md:grid-cols-2 max-md:gap-4">
        <Fact label="New admissions" n={data.intake.newCount} />
        <Fact label="Re-registrations" n={data.intake.rereg} />
        <Fact label="Sibling claims to verify" n={data.intake.siblingClaims} />
        <Fact label="Transport opted in" n={data.intake.transport} />
      </dl>
    </Section>
  );
  return (
    <div data-testid="dashboard-shell" data-role={rolesOf(user).join(" ")} className="grid gap-8 max-md:gap-6">
      <PageHeader
        title="Dashboard"
        breadcrumb={[{ label: portalName }]}
        meta={
          <MetaList>
            {formatDay(today())}
            {institutions.length > 1 ? null : institutions[0] ? (
              <InstitutionName name={institutions[0].name} />
            ) : (
              "No institution assigned yet"
            )}
          </MetaList>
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
                  href: id ? `${base}?institution=${id}` : base,
                  label,
                  current: id === institutionId,
                }))}
              />
            </ScopeBar>
          )}
          {(admission || academics) && (
            <Section bare title={`Admissions ${formatYears(data.years, { ay: true })}`}>
              <Figures>
                {admission && (
                  <>
                    <Figure
                      icon={Clock3}
                      tone={counts.submitted ? "warning" : "neutral"}
                      label="Awaiting approval"
                      value={counts.submitted}
                    >
                      <Note>{data.oldestDays === null ? undefined : oldestNote(data.oldestDays)}</Note>
                    </Figure>
                    <Figure
                      icon={MessageCircleQuestion}
                      tone={counts.needs_info ? "info" : "neutral"}
                      label="Needs info"
                      value={counts.needs_info}
                    >
                      <Note>{formShare(counts.needs_info)}</Note>
                    </Figure>
                  </>
                )}
                {/* Academics' one figure: the students who wait for a division (N5) */}
                <Figure icon={UsersRound} label="Awaiting division" value={counts.approved} testId="kpi-approved">
                  <Note>{formShare(counts.approved)}</Note>
                </Figure>
                {admission && (
                  <Figure
                    icon={GraduationCap}
                    tone={counts.enrolled ? "success" : "neutral"}
                    label="Enrolled"
                    value={counts.enrolled}
                    testId="kpi-enrolled"
                  >
                    <Note>{formShare(counts.enrolled)}</Note>
                  </Figure>
                )}
              </Figures>
            </Section>
          )}
          {/* what waits for this person comes before any chart (the owner, 13 Dec 2026) */}
          {admission && (
            <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-3">
              <div className="min-w-0 lg:col-span-2" data-testid="awaiting">
                <Section title="Awaiting approval">
                  <ScrollBox className="overflow-x-auto">
                    <Table
                      label="Awaiting approval"
                      caption="Oldest first"
                      rows={queue}
                      rowId={(r) => r.id}
                      person={(r) => r.studentName}
                      empty={<EmptyState centered>Nothing is waiting for approval.</EmptyState>}
                      columns={[
                        {
                          key: "student",
                          header: "Student",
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
                                phone: "line" as const,
                                cell: (r: (typeof queue)[number]) => <InstitutionName name={r.institutionName} />,
                              },
                            ]
                          : []),
                        {
                          key: "type",
                          header: "Type",
                          phone: "line",
                          cell: (r) => formatAdmissionType(r.admissionType, { short: true }),
                        },
                        {
                          key: "grade",
                          header: "Grade",
                          phone: "line",
                          cell: (r) => <span className="whitespace-nowrap">{formatGrade(r.gradeName)}</span>,
                        },
                        { key: "flags", header: "Flags", phone: "pill", cell: (r) => <Flags flags={r.flags} /> },
                      ]}
                    />
                  </ScrollBox>
                  {counts.submitted > queue.length && (
                    <p
                      className="flex flex-wrap items-center gap-x-3 pt-3 text-sm text-muted-foreground max-md:justify-between"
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
                </Section>
              </div>
              {intake}
            </div>
          )}
          {academics && (
            <AcademicsToday
              user={user}
              institutions={institutions}
              institutionId={institutionId}
              acting={sp.acting}
              leave={sp.leave}
            />
          )}
          {fees && (
            <Section bare title={`Fees ${formatYears(data.years, { ay: true })}`}>
              <Figures testId="fee-figures">
                <OwedTile value={fees.pendingNow.amount} testId="pending-now">
                  <p data-testid="figure-note">{count(fees.pendingNow.students, "student")}</p>
                  <p>
                    <Link
                      prefetch={false}
                      href={`/fee-collection${query("payment=pending")}`}
                      className="underline underline-offset-4"
                    >
                      Call list: students with fees pending
                      <LinkPending />
                    </Link>
                  </p>
                </OwedTile>
                <Figure
                  icon={PiggyBank}
                  tone="success"
                  label="Collected this year"
                  value={formatMoney(fees.year.collected)}
                  testId="collected-year"
                >
                  <Note>
                    {fees.year.total > 0
                      ? `${collectedPercent}% of ${formatMoney(fees.year.total)}`
                      : "No fees set yet"}
                  </Note>
                  {fees.year.overpaid > 0 && (
                    <p className="text-xs text-muted-foreground" data-testid="collected-overpaid">
                      Not counting {formatMoney(fees.year.overpaid)} overpaid
                    </p>
                  )}
                </Figure>
                {fees.today && (
                  <Figure
                    icon={WalletMinimal}
                    label="Today’s collection"
                    value={formatMoney(fees.today.received)}
                    testId="today-collection"
                  >
                    <Note>{count(fees.today.receipts, "receipt")}</Note>
                    {fees.today.received > 0 && (
                      <dl className={PAIRS}>
                        {PAYMENT_MODES.filter((m) => fees.today!.byMode[m] > 0).map((m) => (
                          <Fragment key={m}>
                            <dt>{MODE_LABEL[m]}</dt>
                            <dd>{formatMoney(fees.today!.byMode[m])}</dd>
                          </Fragment>
                        ))}
                      </dl>
                    )}
                    {fees.today.refunds > 0 && (
                      <dl className={`${PAIRS} border-t pt-1`} data-testid="today-net">
                        <dt>Refunds today</dt>
                        <dd>{formatMoney(-fees.today.refunds)}</dd>
                        <dt>Net</dt>
                        <dd className="font-semibold">{formatMoney(fees.today.net)}</dd>
                      </dl>
                    )}
                    <p className="text-sm">
                      <Link
                        prefetch={false}
                        href={`/fee-collection/payments${query()}`}
                        className={buttonVariants({ variant: "link" })}
                      >
                        Today in the payments log
                        <LinkPending />
                      </Link>
                    </p>
                  </Figure>
                )}
                {fees.refundRequests !== null && (
                  <Figure
                    icon={Undo2}
                    tone={fees.refundRequests ? "warning" : "neutral"}
                    label="Refund requests waiting"
                    value={fees.refundRequests}
                    testId="refund-requests-waiting"
                  >
                    <Note>{fees.refundRequests === 0 ? "Nothing to decide" : "Waiting for a decision"}</Note>
                    <p className="text-sm">
                      <Link
                        prefetch={false}
                        href="/fee-collection/refund-requests"
                        className={buttonVariants({ variant: "link" })}
                      >
                        Refund requests
                        <LinkPending />
                      </Link>
                    </p>
                  </Figure>
                )}
              </Figures>
              <div className="mt-6 max-md:mt-3" data-surface="" data-testid="chart-fees">
                <p className="mb-2 text-sm">
                  The year’s fees <span className="text-muted-foreground">every fee plan of the year</span>
                </p>
                <ChartShare
                  label="The year’s fees"
                  empty="No fees are set for this year yet."
                  parts={[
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
              </div>
            </Section>
          )}
          <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2" data-testid="charts">
            {fees && (
              <ChartCard title="Money received by month" note={`${fees.span}, net of refunds`} testId="chart-months">
                <ChartColumns
                  label="Money received by month"
                  empty="No money has been received this year."
                  columns={fees.byMonth.map((m) => {
                    // money dated before or after the year's months has a column of its own, two words long
                    const outside = /^(Before|After) /.exec(m.label)?.[1];
                    return {
                      label: m.label,
                      short: outside ?? m.label.charAt(0),
                      wide: !!outside,
                      value: m.amount,
                      text: formatMoney(m.amount),
                    };
                  })}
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
                  share={false}
                  empty="Nothing of this year is pending."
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
            {academics && (
              <ChartCard title="Students by grade" note="Enrolled this year" testId="chart-grades">
                <ChartColumns
                  label="Students by grade"
                  empty="No students are enrolled yet."
                  head={["Grade", "Students"]}
                  legend={
                    names.length > 1 ? names.map((n) => ({ tone: institutionTone(tones, n), label: n })) : undefined
                  }
                  columns={data.grades.map((g) => ({
                    // a column is narrow: "KG 1" (it may break in two lines), and a grade by its number alone
                    label: formatGrade(g.gradeName).replace(/^Grade /, ""),
                    name: gradeLabel(g.gradeName, g.institutionName, names.length > 1),
                    value: g.n,
                    text: String(g.n),
                    tone: institutionTone(tones, g.institutionName),
                  }))}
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
            {admission && (
              <ChartCard title="Admissions this year" note="Share of all forms submitted" testId="chart-admissions">
                <ChartBar
                  label="Admissions this year"
                  total={forms}
                  empty="No forms have been submitted this year."
                  items={[
                    { label: "Submitted", value: forms },
                    { label: "Approved so far", value: approved },
                    { label: "Enrolled", value: counts.enrolled, tone: "success" },
                    { label: "Needs info", value: counts.needs_info, tone: "warning" },
                    { label: "Rejected", value: counts.rejected, tone: "danger" },
                  ]}
                />
              </ChartCard>
            )}
            {fees && (
              <div className="min-w-0" data-testid="owing">
                <Section title="Students owing most">
                  <ScrollBox className="overflow-x-auto">
                    <Table
                      label="Students owing most"
                      rows={fees.topOwing}
                      rowId={(r) => r.enrolmentId}
                      person={(r) => r.studentName}
                      empty={<EmptyState centered>Nobody owes a fee of this year that is due.</EmptyState>}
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
                                phone: "line" as const,
                                cell: (r: (typeof fees.topOwing)[number]) => (
                                  <InstitutionName name={r.institutionName} />
                                ),
                              },
                            ]
                          : []),
                        {
                          key: "grade",
                          header: "Grade",
                          phone: "line",
                          cell: (r) => <span className="whitespace-nowrap">{formatGrade(r.gradeName)}</span>,
                        },
                        {
                          key: "pending",
                          header: "Pending",
                          phone: "end",
                          type: "money" as const,
                          cell: (r) => r.pending,
                        },
                      ]}
                    />
                  </ScrollBox>
                </Section>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
