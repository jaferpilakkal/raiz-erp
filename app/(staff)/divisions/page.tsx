import { MetaList } from "@/components/ui/meta-list";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Section } from "@/components/ui/section";
import { Plus } from "lucide-react";
import { Hint } from "@/components/ui/help";
import { ScopeBar } from "@/components/ui/scope-bar";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Disclosure } from "@/components/Disclosure";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { MoveClass } from "@/components/MoveClass";
import { PickerForm } from "@/components/PickerForm";
import { PrintButton } from "@/components/PrintButton";
import { RemoveDivision } from "@/components/RemoveDivision";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Tag } from "@/components/ui/tag";
import { EmptyState } from "@/components/ui/empty-state";
import { allocateAction, createDivisionAction, saveDivisionAction } from "@/lib/actions/divisions";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { classMove, divisionScreen } from "@/lib/db/divisions";
import { formatAdmissionType, formatGrade, formatSeats, formatYear, formatYears, isFull } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";

const quiet = "text-muted-foreground";
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
type Row = Awaited<ReturnType<typeof divisionScreen>>["divisions"][number];

/**
 * Screen 8, step 3 (academic coordinator): divisions of one grade in the current year, the approved students waiting
 * for one, and the division record with its roll. Allocating makes the students Enrolled and writes their ID and OT
 * cards (screen 9). All institutions / All grades list every division, with no queue (owner, 7 Dec 2026). The school
 * year is picked on top, and on next year's page a whole class of this year moves at once (Y7).
 */
export default async function DivisionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!may(user, "division.manage")) notFound();
  const sp = await searchParams;
  const s = await divisionScreen(user, {
    institutionId: one(sp.institution),
    gradeId: one(sp.grade),
    divisionId: one(sp.division),
    year: one(sp.year),
  });
  const { institution: inst, grade, division: d, from } = s;
  const scope = {
    institution: inst?.id ?? "all",
    grade: grade?.id ?? "all",
    ...(s.year.value && { year: s.year.value }),
  };
  const href = (divisionId: string) => `/divisions?${new URLSearchParams({ ...scope, division: divisionId })}`;
  const keep = { ...scope, ...(d && { division: d.id }) };
  const here = `/divisions?${new URLSearchParams(keep)}`;
  const move =
    s.movesClasses && inst && one(sp.move)
      ? await classMove(user, { institutionId: inst.id, fromId: one(sp.from), toId: one(sp.to) })
      : null;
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
      <BesideRecord>
        <PageHeader
          title="Divisions"
          meta={s.years.length > 0 && <MetaList>{formatYears(s.years, { ay: true })}</MetaList>}
          actions={
            s.movesClasses && (
              <Link
                prefetch={false}
                scroll={false}
                href={`${here}&move=1`}
                className={buttonVariants({ variant: "primary" })}
              >
                Move a whole class
                <LinkPending />
              </Link>
            )
          }
        />
        <PickerForm data-testid="pickers">
          <ScopeBar label="Scope">
            {s.institutions.length > 1 && (
              <Field label="Institution">
                <Select className="w-auto" name="institution" defaultValue={inst?.id ?? "all"} aria-label="Institution">
                  <option value="all">All institutions</option>
                  {s.institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {s.institutions.length === 1 && (
              <Field label="Institution">
                <span className="py-2 font-semibold">{inst?.name}</span>
              </Field>
            )}
            {s.year.names.length > 0 && (
              <Field label="School year">
                <Select className="w-auto" name="year" defaultValue={s.year.value} aria-label="School year">
                  {s.year.differ && <option value="">Current</option>}
                  {s.year.names.map((y) => (
                    <option key={y} value={y}>
                      {formatYear(y)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {(s.grades.length > 0 || s.allInstitutions) && (
              <Field label="Grade">
                <Select className="w-auto" name="grade" defaultValue={grade?.id ?? "all"} aria-label="Grade">
                  <option value="all">All grades</option>
                  {s.grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {formatGrade(g.name)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </ScopeBar>
        </PickerForm>
      </BesideRecord>

      {(!inst && !s.allInstitutions) || !s.years.length || (!grade && !s.allGrades) ? (
        <EmptyState>
          {!inst && !s.allInstitutions
            ? "No institution assigned yet."
            : !s.years.length
              ? "No academic year yet."
              : "This institution runs no grades yet."}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[6fr_5fr]">
          <BesideRecord>
            <div className="grid min-w-0 gap-5">
              <div className="min-w-0" data-testid="divisions">
                <Section title={grade ? `${formatGrade(grade.name)} divisions` : "All divisions"}>
                  <ScrollBox className="overflow-x-auto">
                    <Table
                      label="Divisions"
                      phone="list"
                      rows={s.divisions}
                      rowId={(x) => x.id}
                      rowCurrent={(x) => x.id === d?.id}
                      empty={
                        <EmptyState centered>
                          {grade ? `No divisions in ${formatGrade(grade.name)} yet.` : "No divisions this year yet."}
                        </EmptyState>
                      }
                      columns={[
                        {
                          key: "name",
                          header: "Division",
                          cell: (x) => (
                            <Link
                              prefetch={false}
                              href={`${href(x.id)}#division`}
                              className={`${ROW_LINK} ${x.id === d?.id ? "font-semibold" : ""}`}
                              aria-current={x.id === d?.id ? "true" : undefined}
                            >
                              {x.name}
                              <LinkPending />
                            </Link>
                          ),
                        },
                        ...(s.allInstitutions
                          ? [
                              {
                                key: "institution",
                                header: "Institution",
                                phone: "line" as const,
                                cell: (x: Row) => <InstitutionName name={x.institution} />,
                              },
                            ]
                          : []),
                        ...(s.allGrades
                          ? [
                              {
                                key: "grade",
                                header: "Grade",
                                phone: "line" as const,
                                type: "date" as const,
                                cell: (x: Row) => formatGrade(x.grade),
                              },
                            ]
                          : []),
                        { key: "teacher", header: "Class teacher", phone: "line", cell: (x) => x.teacher ?? <Empty /> },
                        {
                          key: "allocated",
                          header: "Allocated",
                          phone: "tile",
                          type: "numeric",
                          cell: (x) => x.allocated,
                        },
                        {
                          key: "capacity",
                          header: "Capacity",
                          phone: "tile",
                          type: "numeric",
                          cell: (x) => x.capacity,
                        },
                        // next year's classes say where their children come from (Y7)
                        ...(from
                          ? [{ key: "from", header: "From", cell: (x: Row) => from.get(x.id) ?? <Empty /> }]
                          : []),
                      ]}
                    />
                  </ScrollBox>
                  {/* a division belongs to its grade: it is named "A", and prints as "GRADE-7 · A" (owner, 23 Nov 2026) */}
                  {!inst || !grade ? (
                    <p className={`mt-3 text-sm ${quiet}`}>Choose one grade to add a division or allocate students.</p>
                  ) : !grade.on ? (
                    <p className={`mt-3 text-sm ${quiet}`}>
                      {formatGrade(grade.name)} is switched off in Masters. Switch it on there to add a division.
                    </p>
                  ) : (
                    <Disclosure
                      label={`New division in ${formatGrade(grade.name)}`}
                      icon={<Plus aria-hidden="true" />}
                      variant="ghost"
                      size="sm"
                      testId="new-division"
                      className="mt-2 text-sm"
                      panelClassName="mt-3"
                    >
                      <ActionForm
                        action={createDivisionAction.bind(null, inst.id, grade.id)}
                        submit="Create division"
                        clearOnChange
                        primary
                      >
                        {/* one institution is chosen here, so the year on the page is one of its own */}
                        <input type="hidden" name="academicYearId" value={s.year.yearIds[0]} />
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
                    </Disclosure>
                  )}
                </Section>
              </div>

              {inst && grade && (
                <div className="min-w-0" data-testid="queue">
                  <Section
                    title="Approved, no division yet"
                    hint={
                      <>
                        <span className="text-sm font-normal text-muted-foreground">{formatGrade(grade.name)}</span>
                        <Hint label="allocation">
                          Status becomes Enrolled. ID card and OT card generated for each student.
                        </Hint>
                      </>
                    }
                  >
                    <ScrollBox className="overflow-x-auto">
                      <Table
                        label="Approved students without a division"
                        phone="list"
                        rows={s.queue}
                        rowId={(q) => q.id}
                        rowLabel={(q) => q.name}
                        empty={<EmptyState centered>No approved students are waiting for a division.</EmptyState>}
                        select={
                          s.divisions.length > 0
                            ? {
                                form: "allocate",
                                name: (q) => `enrolment.${q.id}`,
                                allLabel: "Select every student waiting",
                              }
                            : undefined
                        }
                        bulk={
                          <ActionForm id="allocate" action={allocateAction} submit="Allocate" primary>
                            <label className="flex items-center gap-2">
                              <span>Move selected to</span>
                              <Select className="w-auto" name="divisionId" defaultValue={d?.id}>
                                {s.divisions.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.name}
                                  </option>
                                ))}
                              </Select>
                            </label>
                          </ActionForm>
                        }
                        columns={[
                          {
                            key: "no",
                            header: "Adm. no.",
                            phone: "line",
                            cell: (q) => <span className="whitespace-nowrap">{q.admissionNo}</span>,
                          },
                          {
                            key: "name",
                            header: "Student",
                            phone: "title",
                            cell: (q) => <span className="font-semibold">{q.name}</span>,
                          },
                          {
                            key: "type",
                            header: "Type",
                            phone: "line",
                            cell: (q) => (
                              <span className="text-xs text-muted-foreground">
                                {formatAdmissionType(q.admissionType ?? "new", { short: true })}
                              </span>
                            ),
                          },
                        ]}
                      />
                    </ScrollBox>
                    {s.divisions.length === 0 && s.queue.length > 0 && (
                      <p className={`mt-4 text-sm ${quiet}`}>Create a division first.</p>
                    )}
                  </Section>
                </div>
              )}
            </div>
          </BesideRecord>

          {d ? (
            // #division: below desktop width the record sits under the list, so opening one scrolls to it (the owner, 3 Dec 2026)
            <OpenRecord
              id="division"
              back={{ href: `/divisions?${new URLSearchParams(scope)}`, label: "Divisions" }}
              chosen={d.id === one(sp.division)}
              testId="division-record"
            >
              <LockSection
                key={d.id}
                title={[
                  s.allInstitutions && d.institution,
                  (s.allGrades || s.unlisted) && formatGrade(d.grade),
                  `Division ${d.name}`,
                  s.unlisted && formatYear(d.year, { ay: true }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onUnlock={unlockAction.bind(null, "division", "division", d.id)}
                onSave={saveDivisionAction.bind(null, d.id)}
                view={
                  <DescriptionList
                    columns={2}
                    items={[
                      { label: "Class teacher", value: d.teacher },
                      {
                        label: "Capacity",
                        value: (
                          <span data-testid="capacity">
                            {formatSeats(d.allocated, d.capacity)} allocated
                            {isFull(d.allocated, d.capacity) && <Tag>Full</Tag>}
                          </span>
                        ),
                      },
                    ]}
                  />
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
              <div className="min-w-0" data-testid="roll">
                <Section title="Roll">
                  <ScrollBox className="overflow-x-auto">
                    <Table
                      label="Roll"
                      phone="list"
                      person={(r) => String(r.roll)}
                      rows={s.roll}
                      rowId={(r) => r.enrolmentId}
                      empty={<EmptyState centered>No students allocated yet.</EmptyState>}
                      columns={[
                        // a phone draws the number before the name, and reads it out here
                        { key: "roll", header: "Roll", phone: "day", type: "numeric", cell: (r) => r.roll },
                        {
                          key: "name",
                          header: "Student",
                          cell: (r) => (
                            <Link
                              prefetch={false}
                              href={`/students?${new URLSearchParams({ open: r.enrolmentId, from: here })}#student`}
                              className={ROW_LINK}
                            >
                              {r.name}
                              <LinkPending />
                            </Link>
                          ),
                        },
                        {
                          key: "cards",
                          header: "Cards",
                          phone: "end",
                          cell: (r) =>
                            r.cards === "photo_pending" ? (
                              <Badge role="neutral">Photo missing</Badge>
                            ) : r.cards === "generated" ? (
                              "Generated"
                            ) : (
                              <Empty />
                            ),
                        },
                      ]}
                    />
                  </ScrollBox>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <PrintButton href={`/print/divisions/${d.id}`} label="Print class list" variant="secondary" />
                    {/* one button per card (owner, 7 Dec 2026); screen 9 stays a link away */}
                    <PrintButton href={`/api/divisions/${d.id}/cards/id`} label="Print ID cards" variant="secondary" />
                    <PrintButton href={`/api/divisions/${d.id}/cards/ot`} label="Print OT cards" variant="secondary" />
                    <Link
                      prefetch={false}
                      href={`/divisions/${d.id}/cards`}
                      className={buttonVariants({ variant: "link", className: "self-center" })}
                    >
                      View cards
                      <LinkPending />
                    </Link>
                  </div>
                  {/* a workflow button, not behind the switch (the owner, 8 Dec 2026) */}
                  <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="remove-division">
                    <RemoveDivision
                      key={d.id}
                      id={d.id}
                      name={d.name}
                      backHref={`/divisions?${new URLSearchParams(scope)}`}
                    />
                  </div>
                </Section>
              </div>
            </OpenRecord>
          ) : (
            <EmptyState>Create a division to see its record and roll.</EmptyState>
          )}
        </div>
      )}

      {move && <MoveClass m={move} closeHref={here} keep={keep} />}
    </Page>
  );
}
