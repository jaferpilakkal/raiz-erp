import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { PrintButton } from "@/components/PrintButton";
import { SelectAll } from "@/components/SelectAll";
import { allocateAction, createDivisionAction, saveDivisionAction } from "@/lib/actions/divisions";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { divisionScreen } from "@/lib/db/divisions";

const sel = "rounded border border-input bg-white px-2 py-1";
const num = "p-1 text-right tabular-nums";
const tag = (tone: "g" | "y", text: string) => (
  <span
    className={`rounded px-2 py-0.5 text-xs ${tone === "g" ? "bg-green-100 text-green-900" : "bg-yellow-100 text-yellow-900"}`}
  >
    {text}
  </span>
);
const Box = ({ title, children, testId }: { title: ReactNode; children: ReactNode; testId?: string }) => (
  // min-w-0: a grid item grows to its table's widest word unless told it may shrink, so the table could not scroll
  <section className="min-w-0 rounded-xl border bg-card p-4" data-testid={testId}>
    <h2 className="mb-3 font-medium">{title}</h2>
    {children}
  </section>
);
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Screen 8, step 3 (academic coordinator): divisions of one grade in the current year, the approved students waiting
 * for one, and the division record with its roll. Allocating makes the students Enrolled and writes their ID and OT
 * cards (screen 9).
 */
export default async function DivisionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!can[user.role].has("division.manage")) notFound();
  const sp = await searchParams;
  const s = await divisionScreen(user, {
    institutionId: one(sp.institution),
    gradeId: one(sp.grade),
    divisionId: one(sp.division),
  });
  const { institution: inst, grade, division: d } = s;
  const href = (divisionId: string) =>
    `/divisions?${new URLSearchParams({ institution: inst!.id, grade: grade!.id, division: divisionId })}`;
  const active = s.teachers.filter((t) => t.isActive);
  // the record keeps a teacher switched off since; the select must still offer them
  const recordTeachers = s.teachers.filter((t) => t.isActive || t.id === d?.classTeacherId);
  const teacherOptions = (list: typeof s.teachers) => (
    <>
      <option value="">Not assigned</option>
      {list.map((t) => (
        <option key={t.id} value={t.id}>
          {t.fullName}
        </option>
      ))}
    </>
  );

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-xl font-semibold">Divisions</h1>
        <form className="flex flex-wrap items-center gap-2 text-sm" data-testid="pickers">
          {s.institutions.length > 1 && (
            <select name="institution" defaultValue={inst?.id} aria-label="Institution" className={sel}>
              {s.institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          )}
          {s.institutions.length === 1 && <span>{inst?.name}</span>}
          {s.grades.length > 0 && (
            <select name="grade" defaultValue={grade?.id} aria-label="Grade" className={sel}>
              {s.grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          <button className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted">
            Show
          </button>
        </form>
        {s.year && (
          <span className="rounded bg-neutral-100 px-2 py-1 text-sm">AY {s.year.label.replace("-", "–")}</span>
        )}
      </div>

      {!inst || !s.year || !grade ? (
        <p className="text-sm text-neutral-600">
          {!inst
            ? "No institution assigned yet."
            : !s.year
              ? "No academic year is current."
              : "This centre runs no grades yet."}
        </p>
      ) : (
        <>
          <details className="rounded-xl border bg-card p-3 text-sm" data-testid="new-division">
            <summary className="cursor-pointer font-medium">+ New division</summary>
            <div className="mt-3">
              <ActionForm action={createDivisionAction.bind(null, inst.id, grade.id)} submit="Create division" primary>
                <Field label="Division">
                  <input name="name" required placeholder="7-A" className={`${inputClass} w-28`} />
                </Field>
                <Field label="Capacity">
                  <input name="capacity" type="number" min={1} max={999} required className={`${inputClass} w-24`} />
                </Field>
                <Field label="Class teacher">
                  <select name="classTeacherId" defaultValue="" className={sel}>
                    {teacherOptions(active)}
                  </select>
                </Field>
              </ActionForm>
            </div>
          </details>

          <Box title={`${grade.name} divisions`} testId="divisions">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-600">
                    <th>Division</th>
                    <th>Class teacher</th>
                    <th className="text-right">Allocated</th>
                    <th className="text-right">Capacity</th>
                    <th>
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.divisions.map((x) => (
                    <tr key={x.id} className={`border-t ${x.id === d?.id ? "bg-neutral-50" : ""}`}>
                      <td className="font-medium">{x.name}</td>
                      <td>{x.teacher ?? tag("y", "Not assigned")}</td>
                      <td className={num}>{x.allocated}</td>
                      <td className={num}>{x.capacity}</td>
                      <td className="text-right">
                        <Link
                          prefetch={false}
                          href={href(x.id)}
                          aria-label={`Open ${x.name}`}
                          className="rounded-lg border border-input bg-card px-2.5 py-1 font-medium hover:bg-muted"
                        >
                          Open
                          <LinkPending />
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {!s.divisions.length && (
                    <tr>
                      <td colSpan={5} className="p-2 text-neutral-500">
                        No divisions in {grade.name} yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Box>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Box
              testId="queue"
              title={
                <span className="flex justify-between gap-2">
                  Approved, no division yet <span className="text-sm font-normal text-neutral-500">{grade.name}</span>
                </span>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-neutral-600">
                      <th>
                        <SelectAll form="allocate" label="Select every student waiting" />
                      </th>
                      <th>Adm. no.</th>
                      <th>Student</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.queue.map((q) => (
                      <tr key={q.id} className="border-t">
                        <td>
                          <input
                            type="checkbox"
                            form="allocate"
                            name={`enrolment.${q.id}`}
                            aria-label={`Select ${q.name}`}
                          />
                        </td>
                        <td>{q.admissionNo}</td>
                        <td>{q.name}</td>
                        <td>
                          <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs">
                            {q.admissionType === "re_registration" ? "Re-reg" : "New"}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {!s.queue.length && (
                      <tr>
                        <td colSpan={4} className="p-2 text-neutral-500">
                          No approved students are waiting for a division.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {s.divisions.length > 0 ? (
                <div className="mt-3">
                  <ActionForm id="allocate" action={allocateAction} submit="Allocate" primary>
                    <label className="flex items-center gap-2">
                      <span className="text-neutral-600">Move selected to</span>
                      <select name="divisionId" defaultValue={d?.id} className={sel}>
                        {s.divisions.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </ActionForm>
                </div>
              ) : (
                <p className="mt-3 text-sm text-neutral-600">Create a division first.</p>
              )}
              <p className="mt-3 rounded bg-neutral-50 p-2 text-xs text-neutral-700">
                <b>⚙ On Allocate:</b> status → Enrolled · ID card and OT card generated for each student.
              </p>
            </Box>

            {d ? (
              <div className="grid gap-4" data-testid="division-record">
                <LockSection
                  key={d.id}
                  title={`Division ${d.name}`}
                  onSave={saveDivisionAction.bind(null, d.id)}
                  view={
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-neutral-500">Class teacher</dt>
                        <dd>{d.teacher ?? tag("y", "Not assigned")}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-neutral-500">Capacity</dt>
                        <dd data-testid="capacity">
                          {d.capacity} · {d.allocated} allocated
                        </dd>
                      </div>
                    </dl>
                  }
                  fields={
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Class teacher">
                        <select name="classTeacherId" defaultValue={d.classTeacherId ?? ""} className={sel}>
                          {teacherOptions(recordTeachers)}
                        </select>
                      </Field>
                      <Field label="Capacity">
                        <input
                          name="capacity"
                          type="number"
                          min={1}
                          max={999}
                          required
                          defaultValue={d.capacity}
                          className={`${inputClass} w-24`}
                        />
                      </Field>
                    </div>
                  }
                />
                <Box title="Roll" testId="roll">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-neutral-600">
                          <th>Roll</th>
                          <th>Student</th>
                          <th>Cards</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.roll.map((r) => (
                          <tr key={r.enrolmentId} className="border-t">
                            <td className="tabular-nums">{r.roll}</td>
                            <td>
                              <Link
                                prefetch={false}
                                href={`/students?open=${r.enrolmentId}#student`}
                                className="underline"
                              >
                                {r.name}
                                <LinkPending />
                              </Link>
                            </td>
                            <td>
                              {r.cards === "photo_pending"
                                ? tag("y", "Photo pending")
                                : r.cards === "generated"
                                  ? tag("g", "Generated")
                                  : "—"}
                            </td>
                          </tr>
                        ))}
                        {!s.roll.length && (
                          <tr>
                            <td colSpan={3} className="p-2 text-neutral-500">
                              No students allocated yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PrintButton
                      href={`/print/divisions/${d.id}`}
                      label="Print class list"
                      className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted text-sm"
                    />
                    <Link
                      prefetch={false}
                      href={`/divisions/${d.id}/cards`}
                      className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted text-sm"
                    >
                      Print cards
                      <LinkPending />
                    </Link>
                  </div>
                </Box>
              </div>
            ) : (
              <p className="text-sm text-neutral-600">Create a division to see its record and roll.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
