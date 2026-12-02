import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { PrintButton } from "@/components/PrintButton";
import { buttonVariants } from "@/components/ui/button";
import { allocateOneAction } from "@/lib/actions/divisions";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { allocatedStudent, allocationQueue } from "@/lib/db/divisions";
import { formatAdmissionType, formatGrade, formatSeats, formatYear, isFull } from "@/lib/format";

const sel = "rounded-lg border px-3 py-1.5";

/**
 * Every approved student waiting for a division, across grades, each allocated from its own row (owner, 23 Nov 2026).
 * Allocating is screen 8's Allocate for one student: Enrolled, ID and OT cards; the row then leaves the list, and the
 * "Allocated" dialog (`?allocated=<enrolment>`, owner 24 Nov 2026) confirms it with that student's cards to print.
 */
export default async function AllocatePage({ searchParams }: { searchParams: Promise<{ allocated?: string }> }) {
  const user = await requireUser();
  if (!can[user.role].has("enrolment.allocate")) notFound();
  const { allocated } = await searchParams;
  const [{ institutions, year, rows }, done] = await Promise.all([
    allocationQueue(user),
    typeof allocated === "string" ? allocatedStudent(user, allocated) : null,
  ]);
  const multi = institutions.length > 1;
  const centre = (id: string) => institutions.find((i) => i.id === id)?.name;

  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-2xl font-semibold sm:text-[1.625rem]">Waiting for a division</h1>
        {year && (
          <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-muted-foreground">
            {formatYear(year.label, { ay: true })}
          </span>
        )}
      </div>
      <Card title={`Approved, no division yet · ${rows.length}`} testId="allocate">
        <div className="overflow-x-auto">
          <table className={cardTable}>
            <thead>
              <tr>
                <th>Adm. no.</th>
                <th>Student</th>
                {multi && <th>Institution</th>}
                <th>Grade</th>
                <th>Type</th>
                <th>Division</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="whitespace-nowrap">{r.admissionNo}</td>
                  <td className="font-medium">{r.name}</td>
                  {multi && <td>{centre(r.institutionId)}</td>}
                  <td className="whitespace-nowrap">{formatGrade(r.grade)}</td>
                  <td>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {formatAdmissionType(r.admissionType ?? "new", { short: true })}
                    </span>
                  </td>
                  <td>
                    {r.divisions.length ? (
                      <ActionForm action={allocateOneAction} submit="Allocate" primary>
                        <input type="hidden" name={`enrolment.${r.id}`} value="on" />
                        <select name="divisionId" aria-label={`Division for ${r.name}`} className={sel}>
                          {r.divisions.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} · {formatSeats(d.allocated, d.capacity)}
                              {isFull(d.allocated, d.capacity) ? " · Full" : ""}
                            </option>
                          ))}
                        </select>
                      </ActionForm>
                    ) : (
                      <Link
                        prefetch={false}
                        href={`/divisions?${new URLSearchParams({ institution: r.institutionId, grade: r.gradeId })}`}
                        className="font-medium text-primary underline underline-offset-4 hover:no-underline"
                      >
                        Create a {formatGrade(r.grade)} division
                        <LinkPending />
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={multi ? 6 : 5} className="py-6 text-center text-muted-foreground">
                    No approved students are waiting for a division.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 rounded-lg border border-dashed border-primary/40 bg-status-office-soft/50 px-3 py-2 text-xs text-status-office">
          <b>⚙ On Allocate:</b> status → Enrolled · ID card and OT card generated · the student leaves this list.
        </p>
      </Card>
      {done && (
        <Dialog title="Allocated" closeHref="/allocate">
          <p className="font-medium">
            {done.name}{" "}
            <span className="font-normal whitespace-nowrap text-muted-foreground">· {done.admissionNo}</span>
          </p>
          <p className="text-sm">
            {formatGrade(done.grade)} · Division {done.division} · {formatSeats(done.allocated, done.capacity)}
          </p>
          {done.allocated > done.capacity && (
            <p className="mt-3 rounded-lg bg-status-parent-soft px-3 py-2 text-sm text-status-parent">
              Division {done.division} now has {done.allocated} students for {done.capacity} place
              {done.capacity === 1 ? "" : "s"}.
            </p>
          )}
          <p className="mt-3 text-sm text-muted-foreground">Enrolled. The ID card and OT card are ready to print.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <PrintButton href={`/api/documents/${done.idCard}`} label="Print ID card" className={buttonVariants()} />
            <PrintButton
              href={`/api/documents/${done.otCard}`}
              label="Print OT card"
              className={buttonVariants({ variant: "outline" })}
            />
          </div>
        </Dialog>
      )}
    </section>
  );
}
