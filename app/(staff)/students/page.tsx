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
import { Card, cardTable } from "@/components/Card";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RecordSections, recordGrid, Val, type Section } from "@/components/RecordSections";
import { changeStatusAction, moveDivisionAction, savePhotoAction, saveRecordAction } from "@/lib/actions/students";
import { unlockAction } from "@/lib/actions/unlock";
import { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { authorize, can } from "@/lib/authz";
import { LIST_CAP, today } from "@/lib/db/applications";
import { gradeDivisions } from "@/lib/db/divisions";
import { activeAreas } from "@/lib/db/review";
import { academicYears, classChoices, enrolmentScope, studentRecord, studentsList } from "@/lib/db/students";
import { signedUrl } from "@/lib/documents/read";
import { parseStudentFilters } from "@/lib/validators/students";
import { statusChoices } from "@/lib/workflows/transitions";
import { Badge } from "@/components/ui/badge";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import { formatAdmissionType, formatClass, formatGrade, formatYear } from "@/lib/format";

/** A student's "GRADE-3 · A" as "Grade 3 A"; with no division ("GRADE-3 · none"), "Grade 3". */
const klassText = (k: string) => (k.endsWith(" · none") ? formatGrade(k.slice(0, -7)) : formatClass(k));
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
  <Card
    testId={testId}
    title={
      <span className="flex flex-wrap justify-between gap-2">
        {title} {right && <span className="text-sm font-normal text-muted-foreground">{right}</span>}
      </span>
    }
  >
    {children}
  </Card>
);
const Moves = ({ rows }: { rows: [string, string][] }) => (
  <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
    <tbody>
      {rows.map(([from, to]) => (
        <tr key={from} className="border-t first:border-t-0">
          <td className="py-2 whitespace-nowrap text-muted-foreground">{from}</td>
          <td className="py-2">→ {to}</td>
        </tr>
      ))}
    </tbody>
  </table>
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
  if (!can[user.role].has("student.unlock.details")) notFound();
  const { year, ...f } = parseStudentFilters(sp);
  const years = await academicYears();
  const yearId = years.find((y) => y.id === year)?.id ?? years.find((y) => y.isCurrent)?.id ?? years[0]?.id;
  if (!yearId) notFound();
  const filters = { ...f, yearId };
  const openId = typeof sp.open === "string" && z.uuid().safeParse(sp.open).success ? sp.open : null;
  const openStudent = async () => {
    const scope = openId ? await enrolmentScope(openId) : null;
    return scope && authorize(user, "student.unlock.details", { institutionId: scope.institutionId }).ok
      ? studentRecord(openId!)
      : null;
  };
  const [institutions, rows, classes, opened] = await Promise.all([
    visibleInstitutions(user),
    studentsList(user, filters),
    classChoices(user, yearId),
    openStudent(),
  ]);
  const multi = institutions.length > 1;
  const cls = f.divisionId ? `division:${f.divisionId}` : f.gradeId ? `grade:${f.gradeId}` : "";
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur = { year: yearId, institution: f.institutionId, class: cls, status: f.status, q: f.q, ...over };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <Page template="list" className="grid gap-5">
      <PageHeader
        title="Students"
        actions={
          <>
            <Select
              className="w-auto"
              name="year"
              form="student-filters"
              defaultValue={yearId}
              aria-label="Academic year"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {formatYear(y.label, { ay: true })}
                </option>
              ))}
            </Select>
            <a
              href={`/api/students/export?${qs({})}`}
              className={buttonVariants({ variant: "secondary" })}
              data-testid="export"
            >
              Export
            </a>
          </>
        }
      />
      <form id="student-filters" className="flex flex-wrap gap-2" role="search">
        {multi && (
          <Select className="w-auto" name="institution" defaultValue={f.institutionId ?? ""} aria-label="Institution">
            <option value="">Institution · all mine</option>
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>
        )}
        <Select className="w-auto" name="class" defaultValue={cls} aria-label="Grade · division">
          <option value="">Grade · division · all</option>
          {classes.map((c) => (
            <option key={c.value} value={c.value}>
              {formatClass(c.label)}
            </option>
          ))}
        </Select>
        <Select className="w-auto" name="status" defaultValue={f.status ?? ""} aria-label="Status">
          <option value="">Status · all</option>
          {(["approved", "enrolled", "completed", "withdrawn"] as const).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Input
          name="q"
          defaultValue={f.q ?? ""}
          placeholder="Name or admission no."
          aria-label="Search"
          className="min-w-0 flex-[1_1_14rem]"
        />
        <Button variant="secondary">Search</Button>
      </form>

      {/* min-w-0: a grid item grows to its table unless told it may shrink, so the table could not scroll (M7) */}
      <div className="relative min-w-0 overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm [&_td]:px-2.5 [&_th]:px-2.5" data-testid="students">
          <thead>
            <tr>
              <th>Adm. no.</th>
              <th>Student</th>
              {multi && <th>Institution</th>}
              <th>Grade · division</th>
              <th>Type</th>
              <th className="text-right">Fee (AED)</th>
              <th>Enrolment</th>
              <th>Student</th>
              <th>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-t aria-[current=true]:bg-accent"
                aria-current={r.id === opened?.enrolment.id ? "true" : undefined}
              >
                <td className="whitespace-nowrap">{r.admissionNo}</td>
                <td className="font-medium">{r.studentName}</td>
                {multi && <td>{r.institutionName}</td>}
                <td>{formatClass(r.gradeName, r.divisionName)}</td>
                <td>{r.admissionType ? formatAdmissionType(r.admissionType, { short: true }) : <Empty />}</td>
                <td className="text-right">
                  <Money value={r.fee} bare />
                  {r.feeHint && <span className="block text-xs text-muted-foreground">{r.feeHint}</span>}
                </td>
                <td>{enrolmentTag(r.enrolmentStatus)}</td>
                <td>{studentTag(r.studentStatus)}</td>
                <td>
                  <Link
                    prefetch={false}
                    href={`/students?${qs({ open: r.id })}#student`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    aria-label={`Open ${r.studentName}`}
                  >
                    Open
                    <LinkPending />
                  </Link>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9}>
                  <EmptyState centered>No students match.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {rows.length === LIST_CAP && (
          <p className="border-t px-4 py-3 text-xs text-muted-foreground">
            Showing the first {LIST_CAP}. Narrow the filters, or Export for every row.
          </p>
        )}
      </div>

      {/* keyed: opening another student remounts the record, so no unlocked section or typed value carries over */}
      {opened && (
        <Opened
          key={opened.enrolment.id}
          o={opened}
          canChange={authorize(user, "enrolment.changeStatus", opened.enrolment).ok}
          canMove={authorize(user, "enrolment.allocate", opened.enrolment).ok && opened.enrolment.status === "enrolled"}
        />
      )}
    </Page>
  );
}

async function Opened({
  o,
  canChange,
  canMove,
}: {
  o: NonNullable<Awaited<ReturnType<typeof studentRecord>>>;
  canChange: boolean;
  /** An Enrolled student, and a user who places students (ADR-022): the Division section shows. */
  canMove: boolean;
}) {
  const id = o.enrolment.id;
  const [areas, photo, divisions] = await Promise.all([
    activeAreas(),
    signedUrl("photos", o.student.photoPath),
    canMove ? gradeDivisions(o.enrolment) : [],
  ]);
  const choices = statusChoices(o.enrolment.status);
  const save = (section: Section) => saveRecordAction.bind(null, id, section);
  const unlock = (section: Section) => unlockAction.bind(null, "enrolment", section, id);
  const who = `${o.record.studentName} · ${formatYear(o.yearLabel, { ay: true })}`;
  return (
    <div id="student" className="grid scroll-mt-4 gap-5" data-testid="opened">
      <div className="grid gap-5 md:grid-cols-2">
        {canChange && (
          <Box title="Change status" right={who} testId="change-status">
            {choices.length ? (
              <ActionForm action={changeStatusAction} submit="Update status" primary>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="version" value={o.enrolment.version} />
                <div className="grid w-full gap-4">
                  <Field label="Current">
                    <span className="py-1 font-normal">{STATUS_LABEL[o.enrolment.status]}</span>
                  </Field>
                  <Field label="New status">
                    <Select name="status">
                      {choices.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Effective date" required>
                    <DateField name="effectiveDate" defaultValue={today()} required />
                  </Field>
                  <Field label="Reason">
                    <Textarea name="reason" rows={2} placeholder="Required for withdrawn" />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm">{STATUS_LABEL[o.enrolment.status]}: no further status change for this year.</p>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              Status changes are a normal action (the client&apos;s &ldquo;update student status&rdquo;), so they
              aren&apos;t behind the switch.
            </p>
          </Box>
        )}
        <div className="grid content-start gap-5">
          <Box title="Enrolment status" right="per year">
            <Moves
              rows={[
                ["Submitted", "Approved · Needs info · Rejected"],
                ["Needs info", "Approved · Rejected"],
                ["Approved", "Enrolled (by allocation) · Withdrawn"],
                ["Enrolled", "Completed · Withdrawn"],
              ]}
            />
          </Box>
          <Box title="Student status" right="lifelong">
            <Moves
              rows={[
                ["Active", "Withdrawn · Alumni"],
                ["Withdrawn", "Active (rejoins)"],
              ]}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              <b>Active</b> is what the sibling check looks for: a sibling who joined Raiz earlier must be an active
              student for the 10% to apply (age is not checked).
            </p>
          </Box>
        </div>
      </div>

      <h2 className="mt-2 text-xl font-semibold" data-testid="record-title">
        {o.record.studentName}{" "}
        <span className="text-sm font-normal text-muted-foreground">
          {o.student.admissionNo} · {o.institutionName} · {klassText(o.klass)} · {enrolmentTag(o.enrolment.status)}{" "}
          {studentTag(o.student.status)}
        </span>
      </h2>
      <LockSection
        title="Photo"
        onUnlock={unlockAction.bind(null, "enrolment", "photo", id)}
        onSave={savePhotoAction.bind(null, id)}
        view={
          photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a 5-minute signed URL; next/image would cache it
            <img src={photo} alt={`Photo of ${o.record.studentName}`} className="h-32 w-auto rounded-lg border" />
          ) : (
            <p className="text-sm">
              <Badge role="neutral">Photo pending</Badge>
            </p>
          )
        }
        fields={
          <Field label="Photo (JPEG, PNG or WebP, up to 2 MB)" required>
            <FileInput name="photo" accept="image/jpeg,image/png,image/webp" required />
          </Field>
        }
      />
      {canMove && (
        <LockSection
          title="Division"
          onUnlock={unlockAction.bind(null, "enrolment", "division", id)}
          onSave={moveDivisionAction.bind(null, id)}
          view={
            <dl className={recordGrid}>
              <Val label="Grade · division">{klassText(o.klass)}</Val>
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
      <RecordSections r={o.record} areas={areas} save={save} unlock={unlock} transport="shown" />
    </div>
  );
}
