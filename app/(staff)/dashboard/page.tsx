import Link from "next/link";
import { redirect } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { buttonVariants } from "@/components/ui/button";
import { Flags } from "@/components/ui/flags";
import { ArrowDown } from "lucide-react";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { parseFilters } from "@/lib/applications/filters";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { can, ROLE_LABEL } from "@/lib/authz";
import { dashboardData, listApplications } from "@/lib/db/applications";
import { formatAdmissionType, formatGrade, formatYear } from "@/lib/format";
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
const Fact = ({ label, n }: { label: string; n: number }) => (
  <div className="flex justify-between gap-4 py-3">
    <dt>{label}</dt>
    <dd className="tnum font-semibold">{n}</dd>
  </div>
);

const QUEUE = 20; // the awaiting list shows this many, oldest first, and says so when there are more

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  // a role with no admission work (the accountant) starts in fee collection; login and / come through here
  if (!can[user.role].has("application.review") && !can[user.role].has("enrolment.allocate"))
    redirect("/fee-collection");
  const institutions = await visibleInstitutions(user);
  const multi = institutions.length > 1;
  // the drawn institution filter is only for someone with more than one institution; an unknown id means all of them
  const wanted = parseFilters(await searchParams).institutionId;
  const institutionId = multi && institutions.some((i) => i.id === wanted) ? wanted : undefined;
  const f = { institutionId };
  const canReview = can[user.role].has("application.review");
  const [data, queue] = await Promise.all([
    dashboardData(user, f),
    canReview ? listApplications(user, { ...f, status: "submitted" }, { oldestFirst: true, limit: QUEUE }) : [],
  ]);
  const choices: [id: string | undefined, label: string][] = [
    [undefined, institutions.map((i) => i.name).join(" + ")],
    ...institutions.map((i): [string, string] => [i.id, i.name]),
  ];
  return (
    <Page template="dashboard" data-testid="dashboard-shell" data-role={user.role} className="grid gap-5">
      <PageHeader
        title="Dashboard"
        meta={
          <div data-testid="dashboard-institutions">
            {institutions.length ? (
              <MetaList>
                {ROLE_LABEL[user.role]}
                {!multi && institutions[0]?.name}
              </MetaList>
            ) : (
              <MetaList>
                {ROLE_LABEL[user.role]}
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
              note={data.oldestDays === null ? undefined : `Oldest ${data.oldestDays} days`}
            />
            <Kpi label="Needs info" value={data.counts.needs_info} />
            <Kpi label="Awaiting allocation" value={data.counts.approved} testId="kpi-approved" />
            <Kpi label="Enrolled" value={data.counts.enrolled} testId="kpi-enrolled" />
          </div>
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
                        cell: (r) => <span className="font-medium">{r.studentName}</span>,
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
                      {
                        key: "open",
                        header: "Open",
                        type: "actions",
                        cell: (r) => (
                          <Link
                            prefetch={false}
                            href={`/applications/${r.id}`}
                            aria-label={`Open ${r.studentName}`}
                            className={buttonVariants({ variant: "secondary", size: "sm" })}
                          >
                            Open
                            <LinkPending />
                          </Link>
                        ),
                      },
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
