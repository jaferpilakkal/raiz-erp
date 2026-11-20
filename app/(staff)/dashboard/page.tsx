import Link from "next/link";
import { FlagTags } from "@/components/FlagTags";
import { LinkPending } from "@/components/LinkPending";
import type { Tone } from "@/components/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { can, ROLE_LABEL } from "@/lib/authz";
import { dashboardData, listApplications } from "@/lib/db/applications";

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

export default async function DashboardPage() {
  const user = await requireUser();
  const [institutions, data] = await Promise.all([visibleInstitutions(user), dashboardData(user)]);
  const multi = institutions.length > 1;
  const canReview = can[user.role].has("application.review");
  const queue = canReview
    ? await listApplications(user, { status: "submitted" }, { oldestFirst: true, limit: 20 })
    : [];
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
          <h2 className="-mb-2 text-sm font-semibold text-muted-foreground">
            Admissions · AY {data.year.replace("-", "–")}
          </h2>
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
                          <td>{r.admissionType === "new" ? "New" : "Re-reg"}</td>
                          <td className="whitespace-nowrap">{r.gradeName}</td>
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
