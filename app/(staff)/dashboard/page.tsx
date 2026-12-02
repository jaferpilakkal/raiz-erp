import Link from "next/link";
import { redirect } from "next/navigation";
import { FlagTags } from "@/components/FlagTags";
import { LinkPending } from "@/components/LinkPending";
import type { Tone } from "@/components/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { parseFilters } from "@/lib/applications/filters";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { can, ROLE_LABEL } from "@/lib/authz";
import { dashboardData, listApplications } from "@/lib/db/applications";
import { formatAdmissionType, formatGrade, formatYear } from "@/lib/format";

// each counter's edge is its status colour (docs/design-system.md → Status)
const EDGE: Record<Tone, string> = {
  office: "border-l-status-office",
  parent: "border-l-status-parent",
  ok: "border-l-status-ok",
  enrolled: "border-l-status-enrolled",
  closed: "border-l-status-closed",
  done: "border-l-status-done",
};

const Kpi = ({
  label,
  value,
  note,
  tone,
  testId,
}: {
  label: string;
  value: number;
  note: string;
  tone: Tone;
  testId?: string;
}) => (
  <div className={`flex flex-col rounded-xl border border-l-4 bg-card px-4 py-3.5 ${EDGE[tone]}`} data-testid={testId}>
    <div className="text-sm font-medium text-muted-foreground">{label}</div>
    {/* pushed down, so the numbers line up when a label takes two lines */}
    <div data-value className="tnum mt-auto pt-1 text-3xl font-semibold">
      {value}
    </div>
    <div className="text-xs text-muted-foreground">{note}</div>
  </div>
);

const card = "rounded-xl border bg-card";
const cardTitle = "px-5 pt-4 pb-3 text-base font-semibold";
// a list of counts: a line between rows, the number right-aligned
const facts = "divide-y border-t px-5 text-sm";
const Fact = ({ label, n }: { label: string; n: number }) => (
  <div className="flex justify-between gap-4 py-2.5">
    <dt>{label}</dt>
    <dd className="tnum font-semibold">{n}</dd>
  </div>
);

const QUEUE = 20; // the awaiting list shows this many, oldest first, and says so when there are more
const pillLink =
  "rounded-full border border-input bg-card px-3 py-1 text-sm font-medium hover:border-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground";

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
    <section data-testid="dashboard-shell" data-role={user.role} className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">{ROLE_LABEL[user.role]}</h1>
        <p className="text-muted-foreground" data-testid="dashboard-institutions">
          {institutions.map((i) => i.name).join(" · ") || "No institution assigned yet"}
        </p>
      </div>
      {data && (
        <>
          <div className="-mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-1 text-sm font-semibold text-muted-foreground">
              Admissions · {formatYear(data.year, { ay: true })}
            </h2>
            {multi && (
              <nav aria-label="Institution" className="flex flex-wrap gap-2" data-testid="institution-filter">
                {choices.map(([id, label]) => (
                  <Link
                    prefetch={false}
                    key={id ?? "all"}
                    href={id ? `/dashboard?institution=${id}` : "/dashboard"}
                    aria-current={id === institutionId ? "page" : undefined}
                    className={pillLink}
                  >
                    {label}
                    <LinkPending />
                  </Link>
                ))}
              </nav>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Submitted · awaiting approval"
              value={data.counts.submitted}
              note={data.oldestDays === null ? "none waiting" : `oldest ${data.oldestDays} days`}
              tone="office"
            />
            <Kpi label="Needs info" value={data.counts.needs_info} note="waiting on parent" tone="parent" />
            <Kpi
              label="Approved · awaiting division"
              value={data.counts.approved}
              note="step 3 queue"
              tone="ok"
              testId="kpi-approved"
            />
            <Kpi
              label="Enrolled"
              value={data.counts.enrolled}
              note="cards generated"
              tone="enrolled"
              testId="kpi-enrolled"
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            {canReview && (
              <div className={`${card} overflow-hidden lg:col-span-2`}>
                <h2 className={cardTitle}>Awaiting approval · oldest first</h2>
                <div className="overflow-x-auto border-t">
                  <table className="w-full text-sm [&_td]:px-2.5 [&_th]:px-2.5" data-testid="awaiting">
                    <thead>
                      <tr>
                        <th>Student</th>
                        {multi && <th>Institution</th>}
                        <th>Type</th>
                        <th>Grade</th>
                        <th>Flags</th>
                        <th>
                          <span className="sr-only">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {queue.map((r) => (
                        <tr key={r.id} className="border-t">
                          <td className="font-medium">{r.studentName}</td>
                          {multi && <td>{r.institutionName}</td>}
                          <td>{formatAdmissionType(r.admissionType, { short: true })}</td>
                          <td className="whitespace-nowrap">{formatGrade(r.gradeName)}</td>
                          <td>
                            <FlagTags flags={r.flags} />
                          </td>
                          <td className="text-right">
                            <Link
                              prefetch={false}
                              href={`/applications/${r.id}`}
                              aria-label={`Open ${r.studentName}`}
                              className={buttonVariants({ variant: "outline", size: "sm" })}
                            >
                              Open
                              <LinkPending />
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {!queue.length && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-muted-foreground">
                            Nothing is waiting for approval.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {data.counts.submitted > queue.length && (
                  <p className="border-t px-5 py-3 text-sm text-muted-foreground" data-testid="awaiting-more">
                    {queue.length} of {data.counts.submitted} shown ·{" "}
                    <Link
                      prefetch={false}
                      href={`/submissions?status=submitted${institutionId ? `&institution=${institutionId}` : ""}`}
                      className="font-medium text-primary underline-offset-4 hover:underline"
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
    </section>
  );
}
