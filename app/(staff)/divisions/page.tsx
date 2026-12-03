import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Section } from "@/components/ui/section";
import { Plus } from "lucide-react";
import { Hint } from "@/components/ui/help";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Table } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Disclosure } from "@/components/Disclosure";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { PickerForm } from "@/components/PickerForm";
import { PrintButton } from "@/components/PrintButton";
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
import { ScrollBox } from "@/components/ui/scroll-box";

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
      <PickerForm data-testid="pickers">
        <ScopeBar label="Scope">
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
        </ScopeBar>
      </PickerForm>

      {!inst || !s.year || !grade ? (
        <EmptyState>
          {!inst
            ? "No institution assigned yet."
            : !s.year
              ? "No academic year is current."
              : "This centre runs no grades yet."}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="grid min-w-0 gap-5">
            <div className="min-w-0" data-testid="divisions">
              <Section title={`${formatGrade(grade.name)} divisions`} surface="boxed">
                <ScrollBox className="overflow-x-auto">
                  <Table
                    label="Divisions"
                    rows={s.divisions}
                    rowId={(x) => x.id}
                    empty={<EmptyState centered>No divisions in {formatGrade(grade.name)} yet.</EmptyState>}
                    columns={[
                      {
                        key: "name",
                        header: "Division",
                        cell: (x) =>
                          x.id === d?.id ? (
                            <span aria-current="true" className="font-semibold text-primary">
                              {x.name}
                            </span>
                          ) : (
                            <span className="font-medium">{x.name}</span>
                          ),
                      },
                      { key: "teacher", header: "Class teacher", cell: (x) => x.teacher ?? <Empty /> },
                      { key: "allocated", header: "Allocated", type: "numeric", cell: (x) => x.allocated },
                      { key: "capacity", header: "Capacity", type: "numeric", cell: (x) => x.capacity },
                      {
                        key: "open",
                        header: "Open",
                        type: "actions",
                        cell: (x) => (
                          <Link
                            prefetch={false}
                            href={href(x.id)}
                            aria-label={`Open ${x.name}`}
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
                {/* a division belongs to its grade: it is named "A", and prints as "GRADE-7 · A" (owner, 23 Nov 2026) */}
                <Disclosure
                  label={`New division in ${formatGrade(grade.name)}`}
                  icon={<Plus aria-hidden="true" />}
                  variant="ghost"
                  size="sm"
                  testId="new-division"
                  className="mt-4 border-t py-3 text-sm"
                  panelClassName="mt-3"
                >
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
                </Disclosure>
              </Section>
            </div>

            <div className="min-w-0" data-testid="queue">
              <Section
                title="Approved, no division yet"
                surface="boxed"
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
                    }
                    columns={[
                      {
                        key: "no",
                        header: "Adm. no.",
                        cell: (q) => <span className="whitespace-nowrap">{q.admissionNo}</span>,
                      },
                      { key: "name", header: "Student", cell: (q) => <span className="font-medium">{q.name}</span> },
                      {
                        key: "type",
                        header: "Type",
                        cell: (q) => (
                          <span className="text-xs text-muted-foreground">
                            {formatAdmissionType(q.admissionType ?? "new", { short: true })}
                          </span>
                        ),
                      },
                    ]}
                  />
                </ScrollBox>
                {s.divisions.length === 0 && <p className={`mt-4 text-sm ${quiet}`}>Create a division first.</p>}
              </Section>
            </div>
          </div>

          {d ? (
            <div className="grid min-w-0 gap-5" data-testid="division-record">
              <LockSection
                key={d.id}
                title={`Division ${d.name}`}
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
                <Section title="Roll" surface="boxed">
                  <ScrollBox className="overflow-x-auto">
                    <Table
                      label="Roll"
                      rows={s.roll}
                      rowId={(r) => r.enrolmentId}
                      empty={<EmptyState centered>No students allocated yet.</EmptyState>}
                      columns={[
                        { key: "roll", header: "Roll", type: "numeric", cell: (r) => r.roll },
                        {
                          key: "name",
                          header: "Student",
                          cell: (r) => (
                            <Link
                              prefetch={false}
                              href={`/students?open=${r.enrolmentId}#student`}
                              className={buttonVariants({ variant: "link" })}
                            >
                              {r.name}
                              <LinkPending />
                            </Link>
                          ),
                        },
                        {
                          key: "cards",
                          header: "Cards",
                          cell: (r) =>
                            r.cards === "photo_pending" ? (
                              <Badge role="neutral">Photo pending</Badge>
                            ) : r.cards === "generated" ? (
                              "Generated"
                            ) : (
                              <Empty />
                            ),
                        },
                      ]}
                    />
                  </ScrollBox>
                  <div className="mt-4 flex flex-wrap gap-2 border-t py-4">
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
                </Section>
              </div>
            </div>
          ) : (
            <EmptyState>Create a division to see its record and roll.</EmptyState>
          )}
        </div>
      )}
    </Page>
  );
}
