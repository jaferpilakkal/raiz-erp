import Link from "next/link";
import { FlagTags } from "@/components/FlagTags";
import { LinkPending } from "@/components/LinkPending";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { can, ROLE_LABEL } from "@/lib/authz";
import { dashboardData, listApplications } from "@/lib/db/applications";

const Kpi = ({ label, value, note, testId }: { label: string; value: number; note: string; testId?: string }) => (
  <div className="rounded-xl border bg-card p-3" data-testid={testId}>
    <div className="text-xs text-neutral-600">{label}</div>
    <div className="text-2xl font-semibold">{value}</div>
    <div className="text-xs text-neutral-500">{note}</div>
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
    <section data-testid="dashboard-shell" data-role={user.role} className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">{ROLE_LABEL[user.role]}</h1>
        <p className="text-sm text-neutral-600" data-testid="dashboard-institutions">
          {institutions.map((i) => i.name).join(" · ") || "No institution assigned yet"}
        </p>
      </div>
      {data && (
        <>
          <p className="text-sm text-neutral-600">Admissions · AY {data.year.replace("-", "–")}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Submitted · awaiting approval"
              value={data.counts.submitted}
              note={data.oldestDays === null ? "none waiting" : `oldest ${data.oldestDays} days`}
            />
            <Kpi label="Needs info" value={data.counts.needs_info} note="waiting on parent" />
            <Kpi
              label="Approved · awaiting division"
              value={data.counts.approved}
              note="step 3 queue"
              testId="kpi-approved"
            />
            <Kpi label="Enrolled" value={data.counts.enrolled} note="cards generated" testId="kpi-enrolled" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {canReview && (
              <div className="rounded-xl border bg-card p-3 lg:col-span-2">
                <h2 className="mb-2 text-sm font-semibold">Awaiting approval · oldest first</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" data-testid="awaiting">
                    <thead>
                      <tr className="text-left text-neutral-600">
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
                          <td>{r.studentName}</td>
                          {multi && <td>{r.institutionName}</td>}
                          <td>{r.admissionType === "new" ? "New" : "Re-reg"}</td>
                          <td>{r.gradeName}</td>
                          <td>
                            <FlagTags flags={r.flags} />
                          </td>
                          <td className="text-right">
                            <Link
                              prefetch={false}
                              href={`/applications/${r.id}`}
                              aria-label={`Open ${r.studentName}`}
                              className="rounded-lg border border-input bg-card px-2.5 py-1 font-medium hover:bg-muted"
                            >
                              Open
                              <LinkPending />
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {!queue.length && (
                        <tr>
                          <td colSpan={6} className="p-2 text-neutral-500">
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
              <div className="rounded-xl border bg-card p-3">
                <h2 className="mb-2 text-sm font-semibold">This intake</h2>
                <dl className="grid grid-cols-[1fr_auto] gap-1 text-sm">
                  <dt>New admissions</dt>
                  <dd>{data.intake.newCount}</dd>
                  <dt>Re-registrations</dt>
                  <dd>{data.intake.rereg}</dd>
                  <dt>Sibling claims to verify</dt>
                  <dd>{data.intake.siblingClaims}</dd>
                  <dt>Transport opted in</dt>
                  <dd>{data.intake.transport}</dd>
                </dl>
              </div>
              <div className="rounded-xl border bg-card p-3">
                <h2 className="mb-2 text-sm font-semibold">Your institutions</h2>
                <dl className="grid grid-cols-[1fr_auto] gap-1 text-sm" data-testid="per-institution">
                  {data.perInstitution.map((i) => (
                    <div key={i.id} className="contents">
                      <dt>{i.name}</dt>
                      <dd>{i.n}</dd>
                    </div>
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
