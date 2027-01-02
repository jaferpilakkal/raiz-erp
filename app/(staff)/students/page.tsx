import { ArrowRight } from "lucide-react";
import { Section } from "@/components/ui/section";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { FileInput } from "@/components/ui/file-input";
import { Field } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { HealthSection, RecordSections, recordGrid, Val } from "@/components/RecordSections";
import { AbsenceList } from "@/components/teachers/absences";
import { ReportCardList } from "@/components/teachers/class-files";
import { RemarkList } from "@/components/teachers/remarks";
import { DescriptionList } from "@/components/ui/description-list";
import type { RecordSection } from "@/lib/validators/students";
import {
  changeStatusAction,
  moveDivisionAction,
  saveDocumentsAction,
  savePhotoAction,
  saveRecordAction,
} from "@/lib/actions/students";
import { unlockAction } from "@/lib/actions/unlock";
import { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { authorize, may } from "@/lib/authz";
import { LIST_CAP, today } from "@/lib/db/applications";
import { gradeDivisions } from "@/lib/db/divisions";
import { activeAreas } from "@/lib/db/review";
import { classChoices, enrolmentScope, feesListed, studentRecord, studentsList } from "@/lib/db/students";
import { absencesOf } from "@/lib/db/teachers/absences";
import { reportCardsOf } from "@/lib/db/teachers/class-files";
import { studentRemarksOf } from "@/lib/db/teachers/student";
import { canComeBack } from "@/lib/db/reregistration";
import { yearEndNear } from "@/lib/db/year-end";
import { pickYears } from "@/lib/db/years";
import { signedUrl } from "@/lib/documents/read";
import { DocumentsSection, documentUrls } from "@/components/DocumentsSection";
import { parseStudentFilters } from "@/lib/validators/students";
import { wayBack } from "@/lib/way-back";
import { statusChoices } from "@/lib/workflows/transitions";
import { Badge } from "@/components/ui/badge";
import { Tag } from "@/components/ui/tag";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { ROW_LINK, Table } from "@/components/ui/table";
import { Help } from "@/components/ui/help";
import { MetaList } from "@/components/ui/meta-list";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { Tooltip } from "@/components/ui/tooltip";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { EmptyList } from "@/components/ui/empty-state";
import {
  formatAdmissionType,
  formatClass,
  formatGrade,
  formatMoney,
  formatMonthName,
  formatYear,
  initials,
} from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Sheet } from "@/components/ui/sheet";
import { PrintButton } from "@/components/PrintButton";
import { ExportMenu } from "@/components/ui/export-menu";
import { InstitutionName } from "@/components/ui/institution-name";

/** A student's "GRADE-3 A" class key (middle dot between grade and division) as "Grade 3 A"; with no division, "Grade 3". */
const NONE = " \u00b7 none";
const klassText = (k: string) => (k.endsWith(NONE) ? formatGrade(k.slice(0, -NONE.length)) : formatClass(k));
const enrolmentTag = (s: keyof typeof STATUS_LABEL) => <Badge role={STATUS_ROLE[s]}>{STATUS_LABEL[s]}</Badge>;
const studentTag = (s: keyof typeof STUDENT_STATUS_LABEL) => (
  <Badge role={STATUS_ROLE[s]}>{STUDENT_STATUS_LABEL[s]}</Badge>
);
const Box = ({
  title,
  right,
  children,
  testId,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  testId?: string;
}) => (
  <div data-testid={testId}>
    <Section title={title} hint={right && <span className="text-sm font-normal text-muted-foreground">{right}</span>}>
      {children}
    </Section>
  </div>
);
const Moves = ({ rows }: { rows: [string, string[]][] }) => (
  <ul className="grid gap-1">
    {rows.map(([from, to]) => (
      <li key={from} className="flex items-baseline gap-3 py-1">
        <span className="whitespace-nowrap text-muted-foreground">{from}</span>
        <span className="flex items-baseline gap-2">
          <ArrowRight className="size-3 shrink-0 self-center" aria-hidden="true" />
          {to.join(", ")}
        </span>
      </li>
    ))}
  </ul>
);

/**
 * Screen 12, Students & status: each row is a student's enrolment for the selected year. Open shows the drawn Change
 * status box (officers and the super admin) and the student's record behind the switch (owner decision, 18 Nov 2026).
 */
export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!may(user, "student.unlock.details")) notFound();
  const { year, ...f } = parseStudentFilters(sp);
  // the status that was chosen: a search looks in all of them, and it is back once the box is empty
  const status = parseStudentFilters({ ...sp, q: undefined }).status ?? "all";
  const years = await pickYears(user, "student.unlock.details", { ...f, year }, today());
  if (!years.names.length) notFound();
  const openId = typeof sp.open === "string" && z.uuid().safeParse(sp.open).success ? sp.open : null;
  const openStudent = async () => {
    const scope = openId ? await enrolmentScope(openId) : null;
    return scope && authorize(user, "student.unlock.details", { institutionId: scope.institutionId }).ok
      ? studentRecord(openId!, user)
      : null;
  };
  const [institutions, rows, classes, opened, yearEnd] = await Promise.all([
    visibleInstitutions(user, "student.unlock.details"),
    studentsList(user, { ...f, yearIds: years.yearIds }),
    classChoices(user, years.yearIds, "student.unlock.details"),
    openStudent(),
    yearEndNear(user),
  ]);
  const multi = institutions.length > 1;
  type Row = (typeof rows)[number];
  const cls = f.divisionId ? `division:${f.divisionId}` : f.gradeId ? `grade:${f.gradeId}` : "";
  const clearHref = `/students?${new URLSearchParams({ year: years.value })}`;
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    // no status would be Enrolled: "All statuses" is carried as itself
    const cur = { year: years.value, institution: f.institutionId, class: cls, status, q: f.q, ...over };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };

  const classLabel = classes.find((c) => c.value === cls)?.label;
  const applied = filtersOn([
    ["institution", institutions.find((i) => i.id === f.institutionId)?.name],
    ["class", classLabel && formatClass(classLabel)],
    ["status", f.status && STATUS_LABEL[f.status as keyof typeof STATUS_LABEL], "all"],
    ["q", f.q && `“${f.q}”`],
  ]);

  return (
    <Page template="list" className="grid gap-4">
      <BesideRecord>
        <PageHeader
          title="Students"
          count={rows.length}
          actions={
            <>
              {yearEnd && (
                <Link href="/students/year-end" className={buttonVariants({ variant: "secondary" })}>
                  Year end
                </Link>
              )}
              <ExportMenu href={`/api/students/export?${qs({})}`} />
            </>
          }
        />
        <ReloadOnChange>
          <FilterBar
            label="Student filters"
            applied={applied}
            clearHref={clearHref}
            search={
              <Field label="Search" className="min-w-0 flex-[1_1_14rem]">
                <Input name="q" type="search" defaultValue={f.q ?? ""} placeholder="Search name or admission no." />
              </Field>
            }
          >
            <Field label="Academic year">
              <Select key={years.value} className="w-auto" name="year" defaultValue={years.value}>
                {years.differ && <option value="">Current</option>}
                {years.names.map((y) => (
                  <option key={y} value={y}>
                    {formatYear(y, { ay: true })}
                  </option>
                ))}
              </Select>
            </Field>
            {multi && (
              <Field label="Institution">
                <Select className="w-auto" name="institution" defaultValue={f.institutionId ?? ""}>
                  <option value="">All institutions</option>
                  {institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Grade, div.">
              <Select className="w-auto" name="class" defaultValue={cls}>
                <option value="">All grades and divisions</option>
                {classes.map((c) => (
                  <option key={c.value} value={c.value}>
                    {formatClass(c.label)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              {/* keyed: the select shows "All statuses" while a search is on, without a reload */}
              <Select
                key={f.status ?? "all"}
                className="w-auto"
                name="status"
                defaultValue={f.status ?? "all"}
                data-chosen={status}
              >
                <option value="all">All statuses</option>
                {(["approved", "enrolled", "completed", "withdrawn"] as const).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </FilterBar>
        </ReloadOnChange>

        {/* min-w-0: a grid item grows to its table unless told it may shrink; from lg the header sticks to the page */}
        <ScrollBox className="min-w-0 overflow-x-auto xl:overflow-visible" data-testid="students">
          <Table
            showCount
            label="Students"
            rows={rows}
            rowId={(r) => r.id}
            person={(r) => r.studentName}
            rowCurrent={(r) => r.id === opened?.enrolment.id}
            empty={
              <EmptyList what="students" none="No students in this year yet." applied={applied} clearHref={clearHref} />
            }
            columns={[
              { key: "no", header: "Adm. no.", phone: "line", type: "date", cell: (r) => r.admissionNo },
              {
                key: "name",
                header: "Student",
                phone: "title",
                cell: (r) => (
                  <Link
                    prefetch={false}
                    href={`/students?${qs({ open: r.id })}#student`}
                    className={ROW_LINK}
                    aria-current={r.id === opened?.enrolment.id ? "true" : undefined}
                  >
                    {r.studentName}
                    <LinkPending />
                  </Link>
                ),
              },
              ...(multi
                ? [
                    {
                      key: "inst",
                      header: "Institution",
                      phone: "line" as const,
                      cell: (r: Row) => <InstitutionName name={r.institutionName} />,
                    },
                  ]
                : []),
              {
                key: "class",
                header: "Grade, div.",
                phone: "line",
                type: "date",
                cell: (r) => formatClass(r.gradeName, r.divisionName),
              },
              {
                key: "type",
                header: "Type",
                phone: "hidden",
                cell: (r) => (r.admissionType ? formatAdmissionType(r.admissionType, { short: true }) : <Empty />),
              },
              ...(feesListed(user, f.institutionId)
                ? [
                    {
                      key: "fee",
                      header: "Fee",
                      phone: "hidden" as const,
                      type: "money" as const,
                      cell: (r: Row) =>
                        r.fee == null ? null : (
                          <span className="inline-flex items-center gap-2">
                            {r.feeHint && (
                              <Tooltip content={r.feeHint}>
                                <span tabIndex={0} className="cursor-help" data-testid="fee-tag">
                                  <span aria-hidden="true" className="inline-flex gap-2">
                                    {r.feeHint.split(" · ").map((part) => (
                                      <Badge key={part} role="neutral">
                                        {part === "discount" ? "Discount" : "Changed"}
                                      </Badge>
                                    ))}
                                  </span>
                                  <span className="sr-only">{r.feeHint}</span>
                                </span>
                              </Tooltip>
                            )}
                            <Money value={r.fee} bare />
                          </span>
                        ),
                    },
                  ]
                : []),
              {
                key: "enrolment",
                header: "Enrolment",
                // the status chosen in Filters stands over the list: a phone does not repeat it on every line
                phone: f.status ? "hidden" : "end",
                type: "status",
                cell: (r) => enrolmentTag(r.enrolmentStatus),
              },
              {
                key: "student",
                header: "Student status",
                phone: "hidden",
                type: "status",
                cell: (r) => studentTag(r.studentStatus),
              },
            ]}
          />
          {rows.length === LIST_CAP && (
            <p className="mt-2 text-xs text-muted-foreground">
              Showing the first {LIST_CAP}. Narrow the filters, or Export for every row.
            </p>
          )}
        </ScrollBox>
      </BesideRecord>

      {/* keyed: opening another student remounts the record, so no unlocked section or typed value carries over */}
      {opened && (
        <Opened
          key={opened.enrolment.id}
          o={opened}
          from={wayBack(sp.from)}
          listHref={`/students?${qs({})}`}
          canChange={authorize(user, "enrolment.changeStatus", opened.enrolment).ok}
          canHealth={authorize(user, "student.health", opened.enrolment).ok}
          canReRegister={authorize(user, "rereg.manage", opened.enrolment).ok}
          canMove={authorize(user, "enrolment.allocate", opened.enrolment).ok && opened.enrolment.status === "enrolled"}
          transportLink={
            authorize(user, "transport.manage", opened.enrolment).ok
              ? "Change it in Transportation"
              : authorize(user, "fee.read", opened.enrolment).ok
                ? "See transport"
                : null
          }
        />
      )}
    </Page>
  );
}

async function Opened({
  o,
  from,
  listHref,
  canChange,
  canMove,
  canHealth,
  canReRegister,
  transportLink,
}: {
  o: NonNullable<Awaited<ReturnType<typeof studentRecord>>>;
  /** The page the record was opened from, when it was not this list. */
  from: ReturnType<typeof wayBack>;
  /** The list, as it was narrowed. */
  listHref: string;
  canChange: boolean;
  /** An Enrolled student, and a user who places students (ADR-022): the Division section shows. */
  canMove: boolean;
  /** Who keeps Health (T12); everyone who opens the record reads it. */
  canHealth: boolean;
  /** Who answers re-registration for a parent: a child who waits (Y9) or has left (Y10) may get "Re-register". */
  canReRegister: boolean;
  transportLink: string | null;
}) {
  const id = o.enrolment.id;
  const { studentId, institutionId, endedOn } = o.enrolment;
  const day = today();
  const [areas, photo, divisions, absences, remarks, reportCards, comesBack] = await Promise.all([
    activeAreas(institutionId),
    signedUrl("photos", o.student.photoPath),
    canMove ? gradeDivisions(o.enrolment) : [],
    absencesOf(id, institutionId, endedOn && endedOn < day ? endedOn : day), // an approved leave may run past the leaving
    studentRemarksOf(studentId, institutionId), // this institution's only, never the other's (ADR-048)
    reportCardsOf(id),
    canReRegister && (o.waits || canComeBack(id)), // also for a parent who calls after the year's end (gap 6)
  ]);
  const docs = documentUrls("enrolment", id, o.student);
  const choices = statusChoices(o.enrolment.status);
  const save = (section: RecordSection) => saveRecordAction.bind(null, id, section);
  const unlock = (section: RecordSection) => unlockAction.bind(null, "enrolment", section, id);
  return (
    <OpenRecord id="student" testId="opened" back={from ?? { href: listHref, label: "Students" }} everyWidth={!!from}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div
          className="flex min-w-0 flex-col gap-1 max-md:w-full max-md:items-center max-md:text-center max-md:[&_ul]:justify-center"
          data-person-facts=""
          data-testid="record-title"
        >
          <span
            aria-hidden="true"
            className="mb-2 grid size-20 place-items-center rounded-full bg-tray text-2xl font-semibold text-brand-deep md:hidden"
          >
            {initials(o.record.studentName)}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-md:justify-center">
            <h2 className="text-xl font-semibold max-md:basis-full">{o.record.studentName}</h2>
            {enrolmentTag(o.enrolment.status)}
            {/* on a phone only where it says more than the year's own status */}
            <span className={o.enrolment.status === "enrolled" && o.student.status === "active" ? "max-md:hidden" : ""}>
              {studentTag(o.student.status)}
            </span>
            <Help label="status changes">
              <div className="grid gap-3">
                <div>
                  <p className="font-semibold">Enrolment status (per year)</p>
                  <Moves
                    rows={[
                      ["Submitted", ["Approved", "Needs info", "Rejected"]],
                      ["Needs info", ["Approved", "Rejected"]],
                      ["Approved", ["Enrolled (by allocation)", "Withdrawn"]],
                      ["Enrolled", ["Completed", "Withdrawn"]],
                      [
                        "Withdrawn",
                        ["Approved (comes back in the same year, on the same fees; a division is given again)"],
                      ],
                    ]}
                  />
                </div>
                <div>
                  <p className="font-semibold">Student status (lifelong)</p>
                  <Moves
                    rows={[
                      ["Active", ["Withdrawn", "Alumni"]],
                      ["Withdrawn", ["Active (rejoins)"]],
                      ["Alumni", ["Active (comes back)"]],
                    ]}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  <b>The sibling check</b> looks for a brother or sister who joined Raiz earlier, at either institution,
                  with a place in the same school year as the form. That gives the 10%, at any age.
                </p>
              </div>
            </Help>
          </div>
          <MetaList>
            <span>{o.student.admissionNo}</span>
            <InstitutionName name={o.institutionName} />
            <span>{klassText(o.klass)}</span>
            <span>{formatYear(o.yearLabel, { ay: true })}</span>
          </MetaList>
        </div>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:flex-1">
          {o.cards && (
            <>
              <PrintButton href={`/api/documents/${o.cards.id}`} label="Print ID card" variant="secondary" />
              <PrintButton href={`/api/documents/${o.cards.ot}`} label="Print OT card" variant="secondary" />
            </>
          )}
          {o.certificate && (
            <PrintButton
              href={`/api/documents/${o.certificate}`}
              label="Print leaving certificate"
              variant="secondary"
            />
          )}
          {comesBack && (
            <Link
              href={`/re-registration/${id}${from ? `?${new URLSearchParams({ from: from.href })}` : ""}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              Re-register
            </Link>
          )}
          {canChange && choices.length > 0 && (
            <a href="#change-status" className={buttonVariants({ variant: "secondary", className: "max-md:hidden" })}>
              Change status
            </a>
          )}
        </div>
      </header>
      {canChange && (
        <div id="change-status" className="scroll-mt-[calc(var(--bar)+1rem)] md:max-w-lg">
          {/* on a phone a button at the foot, and the form in a sheet over the record */}
          {choices.length > 0 && (
            <div data-dock="" className="md:hidden">
              <Button type="button" popoverTarget="status-sheet">
                Change status
              </Button>
            </div>
          )}
          <Sheet
            id="status-sheet"
            title="Change status"
            close="Close change status"
            className="sheet:[&_section>div:first-child]:hidden"
          >
            <Box title="Change status" testId="change-status">
              {o.balance !== null && (
                <p className="mb-3 text-sm font-semibold" data-testid="left-balance">
                  {o.balance === 0
                    ? "Nothing is owed or due back."
                    : `${formatMoney(Math.abs(o.balance))} ${o.balance > 0 ? "is still owed." : "is due back."}`}
                </p>
              )}
              {choices.length ? (
                <ActionForm action={changeStatusAction} submit="Update status" primary>
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="version" value={o.enrolment.version} />
                  <div className="grid w-full gap-4">
                    <Field label="Current">
                      <span className="py-1 font-normal">{STATUS_LABEL[o.enrolment.status]}</span>
                    </Field>
                    <Field label="New status" required>
                      <Select name="status" required>
                        {/* two ways on: neither is chosen for you, also after a refusal, which resets the form */}
                        {choices.length > 1 && <option value="">Choose…</option>}
                        {choices.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={o.enrolment.status === "withdrawn" ? "Day of return" : "Effective date"} required>
                      <DateField name="effectiveDate" defaultValue={today()} required />
                    </Field>
                    <Field
                      label="Reason"
                      hint={
                        choices.includes("withdrawn") ? "For Withdrawn: printed on the leaving certificate" : undefined
                      }
                    >
                      <Textarea name="reason" rows={2} />
                    </Field>
                  </div>
                </ActionForm>
              ) : (
                <p className="text-sm">{STATUS_LABEL[o.enrolment.status]}: no further status change for this year.</p>
              )}
            </Box>
          </Sheet>
        </div>
      )}
      <LockSection
        title="Photo"
        closed={!o.holds.child}
        onUnlock={unlockAction.bind(null, "enrolment", "photo", id)}
        onSave={savePhotoAction.bind(null, id)}
        view={
          photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a 5-minute signed URL; next/image would cache it
            <img src={photo} alt={`Photo of ${o.record.studentName}`} className="h-32 w-auto rounded-lg border" />
          ) : (
            <Tag>Photo missing</Tag>
          )
        }
        fields={
          <Field label="Photo" required hint="JPEG, PNG or WebP, up to 2 MB">
            <FileInput name="photo" accept="image/jpeg,image/png,image/webp" required />
          </Field>
        }
      />
      <DocumentsSection
        urls={docs}
        closed={!o.holds.child}
        onSave={saveDocumentsAction.bind(null, id)}
        onUnlock={unlockAction.bind(null, "enrolment", "documents", id)}
      />
      {canMove && (
        <LockSection
          title="Division"
          onUnlock={unlockAction.bind(null, "enrolment", "division", id)}
          onSave={moveDivisionAction.bind(null, id)}
          view={
            <dl className={recordGrid}>
              <Val label="Grade, div.">{klassText(o.klass)}</Val>
            </dl>
          }
          fields={
            <Field label="Division">
              <input type="hidden" name="version" value={o.enrolment.version} />
              <Select name="divisionId" defaultValue={o.enrolment.divisionId ?? ""} className="w-fit">
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
          }
        />
      )}
      <RecordSections
        r={o.record}
        areas={areas}
        save={save}
        unlock={unlock}
        transport="shown"
        closed={!o.holds.child}
        parentsClosed={!o.holds.family}
      />
      <HealthSection
        health={o.health}
        version={o.record.version}
        closed={!canHealth || !o.holds.child || o.student.status !== "active"}
        save={save("health")}
        unlock={unlock("health")}
      />
      {/* T12: read only here; the class teacher keeps the last three. Without the bus the area is changed in the record above; with it, in Transportation (gap 17) */}
      <Section title="Transport">
        <DescriptionList
          inline
          items={[
            { label: "Area", value: o.record.areaName },
            ...(o.bus ? [{ label: "Bus", value: o.bus }] : []),
            { label: "Pick-up and drop point", value: o.record.transportOptIn ? o.record.pickupPoint : null },
          ]}
        />
        {o.record.transportOptIn && transportLink && (
          <p className="text-sm">
            <Link href={`/transport/students/${id}`} className="font-semibold underline">
              {transportLink}
            </Link>
          </p>
        )}
      </Section>
      <Section title={`Absences, ${formatMonthName(o.year.from)} to ${formatMonthName(o.year.to)}`}>
        <AbsenceList figures={absences.figures} rows={absences.rows} />
      </Section>
      <Section title="Remarks and appreciations">
        <RemarkList remarks={remarks} of="student" />
      </Section>
      <Section title="Report cards">
        <ReportCardList cards={reportCards} />
      </Section>
    </OpenRecord>
  );
}
