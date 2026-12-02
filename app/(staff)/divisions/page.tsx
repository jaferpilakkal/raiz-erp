import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { PickerForm } from "@/components/PickerForm";
import { PrintButton } from "@/components/PrintButton";
import { SelectAll } from "@/components/SelectAll";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Tag } from "@/components/ui/tag";
import { EmptyState } from "@/components/ui/empty-state";
import { allocateAction, createDivisionAction, saveDivisionAction } from "@/lib/actions/divisions";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";
import { divisionScreen } from "@/lib/db/divisions";
import { formatAdmissionType, formatGrade, formatSeats, formatYear, isFull } from "@/lib/format";

const num = "text-right";
const quiet = "text-muted-foreground";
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
    <Page template="record" className="grid gap-5">
      <PageHeader title="Divisions" meta={s.year && <MetaList>{formatYear(s.year.label, { ay: true })}</MetaList>} />
      <div className="flex flex-wrap items-center gap-3">
        <PickerForm className="flex flex-wrap items-center gap-2" data-testid="pickers">
          {s.institutions.length > 1 && (
            <Select className="w-auto" name="institution" defaultValue={inst?.id} aria-label="Institution">
              {s.institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          )}
          {s.institutions.length === 1 && <span className="font-medium">{inst?.name}</span>}
          {s.grades.length > 0 && (
            <Select className="w-auto" name="grade" defaultValue={grade?.id} aria-label="Grade">
              {s.grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {formatGrade(g.name)}
                </option>
              ))}
            </Select>
          )}
        </PickerForm>
      </div>

      {!inst || !s.year || !grade ? (
        <EmptyState>
          {!inst
            ? "No institution assigned yet."
            : !s.year
              ? "No academic year is current."
              : "This centre runs no grades yet."}
        </EmptyState>
      ) : (
        <>
          <Card title={`${formatGrade(grade.name)} divisions`} testId="divisions">
            <div className="overflow-x-auto">
              <table className={cardTable}>
                <thead>
                  <tr>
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
                    <tr key={x.id} className={`border-t ${x.id === d?.id ? "bg-accent" : ""}`}>
                      <td className="font-medium">{x.name}</td>
                      <td>{x.teacher ?? <Empty />}</td>
                      <td className={num}>{x.allocated}</td>
                      <td className={num}>{x.capacity}</td>
                      <td className="text-right">
                        <Link
                          prefetch={false}
                          href={href(x.id)}
                          aria-label={`Open ${x.name}`}
                          className={buttonVariants({ variant: "secondary", size: "sm" })}
                        >
                          Open
                          <LinkPending />
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {!s.divisions.length && (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState centered>No divisions in {formatGrade(grade.name)} yet.</EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {/* a division belongs to its grade: it is named "A", and prints as "GRADE-7 · A" (owner, 23 Nov 2026) */}
            <details className="mt-4 border-t pt-3 text-sm" data-testid="new-division">
              <summary className="w-fit list-none rounded-md py-1 font-medium text-primary [&::-webkit-details-marker]:hidden">
                + New division in {formatGrade(grade.name)}
              </summary>
              <div className="mt-3">
                <ActionForm
                  action={createDivisionAction.bind(null, inst.id, grade.id)}
                  submit="Create division"
                  primary
                >
                  <Field label="Division" required>
                    <Input name="name" required maxLength={40} placeholder="A" className="w-20" />
                  </Field>
                  <Field label="Capacity" required>
                    <Input name="capacity" type="number" min={1} max={999} required className="w-24" />
                  </Field>
                  <Field label="Class teacher">
                    <Select name="classTeacherId" defaultValue="">
                      {teacherOptions(active)}
                    </Select>
                  </Field>
                </ActionForm>
              </div>
            </details>
          </Card>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card
              testId="queue"
              title={
                <span className="flex justify-between gap-2">
                  Approved, no division yet{" "}
                  <span className="text-sm font-normal text-muted-foreground">{formatGrade(grade.name)}</span>
                </span>
              }
            >
              <div className="overflow-x-auto">
                <table className={cardTable}>
                  <thead>
                    <tr>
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
                          <Checkbox form="allocate" name={`enrolment.${q.id}`} aria-label={`Select ${q.name}`} />
                        </td>
                        <td className="whitespace-nowrap">{q.admissionNo}</td>
                        <td className="font-medium">{q.name}</td>
                        <td>
                          <span className="text-xs text-muted-foreground">
                            {formatAdmissionType(q.admissionType ?? "new", { short: true })}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {!s.queue.length && (
                      <tr>
                        <td colSpan={4}>
                          <EmptyState centered>No approved students are waiting for a division.</EmptyState>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {s.divisions.length > 0 ? (
                <div className="mt-4 border-t pt-4">
                  <ActionForm id="allocate" action={allocateAction} submit="Allocate" primary>
                    <label className="flex items-center gap-2">
                      <span className={quiet}>Move selected to</span>
                      <Select className="w-auto" name="divisionId" defaultValue={d?.id}>
                        {s.divisions.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </ActionForm>
                </div>
              ) : (
                <p className={`mt-4 text-sm ${quiet}`}>Create a division first.</p>
              )}
              <p className="mt-4 rounded-lg border border-dashed border-primary/40 bg-muted px-3 py-2 text-xs text-primary">
                <b>⚙ On Allocate:</b> status → Enrolled · ID card and OT card generated for each student.
              </p>
            </Card>

            {d ? (
              <div className="grid gap-5" data-testid="division-record">
                <LockSection
                  key={d.id}
                  title={`Division ${d.name}`}
                  onUnlock={unlockAction.bind(null, "division", "division", d.id)}
                  onSave={saveDivisionAction.bind(null, d.id)}
                  view={
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[0.9375rem]">
                      <div>
                        <dt className="text-xs text-muted-foreground">Class teacher</dt>
                        <dd className="mt-0.5 font-medium">{d.teacher ?? <Empty />}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Capacity</dt>
                        <dd className="mt-0.5 font-medium" data-testid="capacity">
                          {formatSeats(d.allocated, d.capacity)} allocated
                          {isFull(d.allocated, d.capacity) && <Tag>Full</Tag>}
                        </dd>
                      </div>
                    </dl>
                  }
                  fields={
                    <div className="grid grid-cols-2 gap-4">
                      <Field label="Division" required>
                        <Input name="name" required maxLength={40} defaultValue={d.name} />
                      </Field>
                      <Field label="Class teacher">
                        <Select name="classTeacherId" defaultValue={d.classTeacherId ?? ""}>
                          {teacherOptions(recordTeachers)}
                        </Select>
                      </Field>
                      <Field label="Capacity" required>
                        <Input
                          name="capacity"
                          type="number"
                          min={1}
                          max={999}
                          required
                          defaultValue={d.capacity}
                          className="w-24"
                        />
                      </Field>
                    </div>
                  }
                />
                <Card title="Roll" testId="roll">
                  <div className="overflow-x-auto">
                    <table className={cardTable}>
                      <thead>
                        <tr>
                          <th>Roll</th>
                          <th>Student</th>
                          <th>Cards</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.roll.map((r) => (
                          <tr key={r.enrolmentId} className="border-t">
                            <td>{r.roll}</td>
                            <td>
                              <Link
                                prefetch={false}
                                href={`/students?open=${r.enrolmentId}#student`}
                                className={buttonVariants({ variant: "link" })}
                              >
                                {r.name}
                                <LinkPending />
                              </Link>
                            </td>
                            <td>
                              {r.cards === "photo_pending" ? (
                                <Badge role="neutral">Photo pending</Badge>
                              ) : r.cards === "generated" ? (
                                "Generated"
                              ) : (
                                <Empty />
                              )}
                            </td>
                          </tr>
                        ))}
                        {!s.roll.length && (
                          <tr>
                            <td colSpan={3}>
                              <EmptyState centered>No students allocated yet.</EmptyState>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
                    <PrintButton href={`/print/divisions/${d.id}`} label="Print class list" variant="secondary" />
                    <Link
                      prefetch={false}
                      href={`/divisions/${d.id}/cards`}
                      className={buttonVariants({ variant: "secondary" })}
                    >
                      Print cards
                      <LinkPending />
                    </Link>
                  </div>
                </Card>
              </div>
            ) : (
              <EmptyState>Create a division to see its record and roll.</EmptyState>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
