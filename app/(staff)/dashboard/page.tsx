import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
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
import { DASHBOARD_SCOPE, listApplications, today } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { feeFigures } from "@/lib/db/collection";
import { MODE_LABEL, PAYMENT_MODES } from "@/lib/db/payments";
import { formatAdmissionType, formatGrade, formatMoney, formatYear, oldestNote } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";

const Kpi = ({ label, value, note, testId }: { label: string; value: number; note?: string; testId?: string }) => (
  <div className="flex flex-col rounded-lg border bg-card px-4 py-4" data-testid={testId}>
    <div className="text-sm text-muted-foreground">{label}</div>
    <div data-value className="tnum mt-1 text-2xl font-semibold">
      {value}
    </div>
    {/* always one line tall, so the tiles stay the same height with or without context */}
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

// a fee card's headline: the amount, and under it what it counts
const Figure = ({ amount, note }: { amount: number; note: string }) => (
  <div className="px-4 pb-4">
    <div data-value className="tnum text-2xl font-semibold">
      {formatMoney(amount)}
    </div>
    <div className="text-xs text-muted-foreground" data-testid="figure-note">
      {note}
    </div>
  </div>
);
const cardLink = "border-t px-4 py-3 text-sm";
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const QUEUE = 20; // the awaiting list shows this many, oldest first, and says so when there are more

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  // someone with roles but no admission work (the accountant) starts in fee collection; login and / come through here.
  // No grants at all stays here, on the "No institution assigned yet" message
  if (user.grants.length && !may(user, "application.review") && !may(user, "enrolment.allocate"))
    redirect("/fee-collection");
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
  // the fee cards, for whoever reads fees (the owner, 8 Dec 2026): today's collection and what is pending now
  const fees = data && (await feeFigures(user, { yearId: data.yearId, institutionId }, today()));
  const choices: [id: string | undefined, label: string][] = [
    [undefined, institutions.map((i) => i.name).join(" + ")],
    ...institutions.map((i): [string, string] => [i.id, i.name]),
  ];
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
      {data && (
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
          <h2 className="-mb-2 text-sm font-semibold text-muted-foreground">
            Admissions {formatYear(data.year, { ay: true })}
          </h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Awaiting approval"
              value={data.counts.submitted}
              note={data.oldestDays === null ? undefined : oldestNote(data.oldestDays)}
            />
            <Kpi label="Needs info" value={data.counts.needs_info} />
            <Kpi label="Awaiting allocation" value={data.counts.approved} testId="kpi-approved" />
            <Kpi label="Enrolled" value={data.counts.enrolled} testId="kpi-enrolled" />
          </div>
          {fees && (
            <>
              <h2 className="-mb-2 text-sm font-semibold text-muted-foreground">
                Fees {formatYear(data.year, { ay: true })}
              </h2>
              <div className="grid items-start gap-3 lg:grid-cols-2" data-testid="fee-figures">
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
                        href={`/fee-collection/payments${institutionId ? `?institution=${institutionId}` : ""}`}
                        className={buttonVariants({ variant: "link" })}
                      >
                        Today in the payments log
                        <LinkPending />
                      </Link>
                    </p>
                  </div>
                )}
                <div className={card} data-testid="pending-now">
                  <h2 className={cardTitle}>Pending now</h2>
                  <Figure amount={fees.pending.amount} note={count(fees.pending.students, "student")} />
                  <p className={cardLink}>
                    <Link
                      prefetch={false}
                      href={`/fee-collection?payment=pending${institutionId ? `&institution=${institutionId}` : ""}`}
                      className={buttonVariants({ variant: "link" })}
                    >
                      Call list: students with fees pending
                      <LinkPending />
                    </Link>
                  </p>
                </div>
              </div>
            </>
          )}
          <div className="grid gap-5 lg:grid-cols-3">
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
                              cell: (r: (typeof queue)[number]) => r.institutionName,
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
                {data.counts.submitted > queue.length && (
                  <p
                    className="flex flex-wrap items-center gap-x-3 border-t px-4 py-3 text-sm text-muted-foreground"
                    data-testid="awaiting-more"
                  >
                    <span>
                      {queue.length} of {data.counts.submitted} shown
                    </span>
                    <Link
                      prefetch={false}
                      href={`/submissions?status=submitted${institutionId ? `&institution=${institutionId}` : ""}`}
                      className={buttonVariants({ variant: "link" })}
                    >
                      All forms awaiting approval
                      <LinkPending />
                    </Link>
                  </p>
                )}
              </div>
            )}
            <div className="grid content-start gap-4">
              <div className={card}>
                <h2 className={cardTitle}>This intake</h2>
                <dl className={facts}>
                  <Fact label="New admissions" n={data.intake.newCount} />
                  <Fact label="Re-registrations" n={data.intake.rereg} />
                  <Fact label="Sibling claims to verify" n={data.intake.siblingClaims} />
                  <Fact label="Transport opted in" n={data.intake.transport} />
                </dl>
              </div>
              <div className={card}>
                <h2 className={cardTitle}>Your institutions</h2>
                <p className="-mt-2 px-4 pb-2 text-xs text-muted-foreground">
                  Open applications: submitted, needs info or approved
                </p>
                <dl className={facts} data-testid="per-institution">
                  {data.perInstitution.map((i) => (
                    <Fact key={i.id} label={i.name} n={i.n} />
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </>
      )}
    </Page>
  );
}
