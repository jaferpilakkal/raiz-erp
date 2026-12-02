import { notFound } from "next/navigation";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { TAB, TAB_ROW } from "@/components/NavTabs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Count } from "@/components/ui/count";
import { Empty } from "@/components/ui/empty";
import { Flags } from "@/components/ui/flags";
import { SIBLING_RESULT_ROLE, STATUS_ROLE } from "@/components/ui/status-roles";
import { SelectAll } from "@/components/SelectAll";
import { bulkApproveAction } from "@/lib/actions/review";
import { parseFilters } from "@/lib/applications/filters";
import { isReference } from "@/lib/applications/reference";
import { siblingLabel, STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { visibleInstitutions } from "@/lib/auth/profile";
import { LIST_CAP, listApplications, statusCounts, STATUS_TABS, type ApplicationRow } from "@/lib/db/applications";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";

const TAB_LABEL = {
  all: "All",
  submitted: "Submitted",
  needs_info: "Needs info",
  approved: "Approved",
  enrolled: "Enrolled",
  rejected: "Rejected",
};
const sel = "rounded-lg border px-3 py-1.5";
/** Bulk approve takes only forms with a confirmed number and no open flags (requirements §6 Q2); the server re-checks. */
const bulkReady = (r: ApplicationRow) => OPEN_STATUSES.includes(r.status) && r.admissionNo !== null && !r.flags.length;

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can[user.role].has("application.review")) notFound();
  const f = parseFilters(sp);
  const [institutions, rows, counts] = await Promise.all([
    visibleInstitutions(user),
    listApplications(user, f),
    statusCounts(user, f),
  ]);
  const multi = institutions.length > 1;
  const canApprove = can[user.role].has("application.approve");
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = {
      status: f.status,
      institution: f.institutionId,
      type: f.type,
      sibling: f.sibling,
      q: f.q,
      ...over,
    };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };
  const added = isReference(sp.added) ? sp.added : null;
  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Submissions</h1>
        <div className="flex gap-2">
          <a
            href={`/api/submissions/export?${qs({})}`}
            className={buttonVariants({ variant: "outline" })}
            data-testid="export"
          >
            Export
          </a>
          <Link prefetch={false} href="/submissions/new" className={buttonVariants()}>
            + Manual entry
            <LinkPending />
          </Link>
        </div>
      </div>
      {added && (
        <Alert tone="success">
          <p role="status">
            Form saved. Reference <strong>{added}</strong>.
          </p>
        </Alert>
      )}
      <nav aria-label="Status" className={TAB_ROW}>
        {STATUS_TABS.map((t) => (
          <Link
            prefetch={false}
            key={t}
            href={`/submissions?${qs({ status: t === "all" ? undefined : t })}`}
            aria-current={(f.status ?? "all") === t ? "page" : undefined}
            className={TAB}
          >
            {TAB_LABEL[t]} <Count>{counts[t]}</Count>
            <LinkPending />
          </Link>
        ))}
      </nav>
      <form className="flex flex-wrap gap-2" role="search">
        {f.status && <input type="hidden" name="status" value={f.status} />}
        {multi && (
          <select name="institution" defaultValue={f.institutionId ?? ""} aria-label="Institution" className={sel}>
            <option value="">Institution · all mine</option>
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        )}
        <select name="type" defaultValue={f.type ?? ""} aria-label="Type" className={sel}>
          <option value="">Type · all</option>
          <option value="new">New</option>
          <option value="re_registration">Re-registration</option>
        </select>
        <select name="sibling" defaultValue={f.sibling ?? ""} aria-label="Sibling" className={sel}>
          <option value="">Sibling · any</option>
          <option value="claimed">Claimed, to verify</option>
          <option value="verified">Verified</option>
          <option value="not_eligible">Not eligible</option>
          <option value="none">No sibling</option>
        </select>
        <input
          name="q"
          defaultValue={f.q ?? ""}
          placeholder="Name, admission no., mobile"
          aria-label="Search"
          className={`${sel} min-w-0 flex-[1_1_14rem]`}
        />
        <button className={buttonVariants({ variant: "outline" })}>Search</button>
      </form>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm [&_td]:px-2 [&_th]:px-2" data-testid="submissions">
            <thead>
              <tr>
                {canApprove && (
                  <th>
                    <SelectAll form="bulk-approve" label="Select every form that can be approved" />
                  </th>
                )}
                <th>Adm. no.</th>
                <th>Student</th>
                {multi && <th>Institution</th>}
                <th>Type</th>
                <th>Grade</th>
                <th>Sibling</th>
                <th>Transport</th>
                <th>Status</th>
                <th>Flags</th>
                <th>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  {canApprove && (
                    <td>
                      <input
                        type="checkbox"
                        form="bulk-approve"
                        name={`approve.${r.id}`}
                        disabled={!bulkReady(r)}
                        aria-label={`Select ${r.studentName}`}
                      />
                    </td>
                  )}
                  <td className="whitespace-nowrap">{r.admissionNo ?? r.claimedAdmissionNo ?? <Empty />}</td>
                  <td className="font-medium">{r.studentName}</td>
                  {multi && <td>{r.institutionName}</td>}
                  <td>{formatAdmissionType(r.admissionType, { short: true })}</td>
                  <td className="whitespace-nowrap">{formatGrade(r.gradeName)}</td>
                  <td>
                    {siblingLabel(r) === "—" ? (
                      <Empty />
                    ) : (
                      <Badge role={SIBLING_RESULT_ROLE[siblingLabel(r) as keyof typeof SIBLING_RESULT_ROLE]}>
                        {siblingLabel(r)}
                      </Badge>
                    )}
                  </td>
                  <td>{r.transportOptIn ? r.areaName : <Empty />}</td>
                  <td>
                    <Badge role={STATUS_ROLE[r.listStatus]}>{STATUS_LABEL[r.listStatus]}</Badge>
                  </td>
                  <td>
                    <Flags flags={r.flags} withoutSibling />
                  </td>
                  <td className="text-right">
                    {/* the wireframe: Review for a form waiting on the officer, Open for the rest */}
                    <Link
                      prefetch={false}
                      href={`/applications/${r.id}`}
                      aria-label={`${r.status === "submitted" ? "Review" : "Open"} ${r.studentName}`}
                      className={buttonVariants({
                        variant: r.status === "submitted" ? "default" : "outline",
                        size: "sm",
                      })}
                    >
                      {r.status === "submitted" ? "Review" : "Open"}
                      <LinkPending />
                    </Link>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-muted-foreground">
                    No forms match.
                  </td>
                </tr>
              )}
              {rows.length === LIST_CAP && (
                <tr>
                  <td colSpan={11} className="text-muted-foreground">
                    Showing the newest {LIST_CAP} forms. Narrow the filters, or export to get every row.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {canApprove && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-muted/40 px-4 py-3 text-sm">
            <span className="font-medium text-muted-foreground">With selected:</span>
            <ActionForm id="bulk-approve" action={bulkApproveAction} submit="Approve" />
            <span className="text-xs text-muted-foreground">
              enabled only for rows with a confirmed admission number and no open flags, such as an unverified sibling
              or expired ID
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
