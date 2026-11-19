import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { Field, inputClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RecordSections, type Section } from "@/components/RecordSections";
import { changeStatusAction, savePhotoAction, saveRecordAction } from "@/lib/actions/students";
import { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { authorize, can } from "@/lib/authz";
import { LIST_CAP, today } from "@/lib/db/applications";
import { activeAreas } from "@/lib/db/review";
import { academicYears, classChoices, enrolmentScope, studentRecord, studentsList } from "@/lib/db/students";
import { signedUrl } from "@/lib/documents/read";
import { parseStudentFilters } from "@/lib/validators/students";
import { statusChoices } from "@/lib/workflows/transitions";
import { StatusBadge } from "@/components/StatusBadge";

const sel = "rounded border border-input bg-white px-2 py-1";
const TAG = {
  g: "bg-green-100 text-green-900",
  y: "bg-yellow-100 text-yellow-900",
  k: "bg-neutral-200 text-neutral-900",
};
const tag = (tone: keyof typeof TAG, text: string) => (
  <span className={`rounded px-2 py-0.5 text-xs ${TAG[tone]}`}>{text}</span>
);
const enrolmentTag = (s: keyof typeof STATUS_LABEL) => <StatusBadge status={s} />;
const studentTag = (s: keyof typeof STUDENT_STATUS_LABEL) => <StatusBadge status={s} />;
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
  <section className="min-w-0 rounded-xl border bg-card p-4" data-testid={testId}>
    <h2 className="mb-3 flex flex-wrap justify-between gap-2 font-medium">
      {title} {right && <span className="text-sm font-normal text-neutral-600">{right}</span>}
    </h2>
    {children}
  </section>
);
const Moves = ({ rows }: { rows: [string, string][] }) => (
  <table className="w-full text-sm">
    <tbody>
      {rows.map(([from, to]) => (
        <tr key={from} className="border-t first:border-t-0">
          <td className="py-1 pr-2 text-neutral-600">{from}</td>
          <td className="py-1">→ {to}</td>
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
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Students &amp; status</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <select name="year" form="student-filters" defaultValue={yearId} aria-label="Academic year" className={sel}>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                AY {y.label}
              </option>
            ))}
          </select>
          <a
            href={`/api/students/export?${qs({})}`}
            className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted"
            data-testid="export"
          >
            Export
          </a>
        </div>
      </div>
      <form id="student-filters" className="flex flex-wrap gap-2 text-sm" role="search">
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
        <select name="class" defaultValue={cls} aria-label="Grade · division" className={sel}>
          <option value="">Grade · division · all</option>
          {classes.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={f.status ?? ""} aria-label="Status" className={sel}>
          <option value="">Status · all</option>
          {(["approved", "enrolled", "completed", "withdrawn"] as const).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <input
          name="q"
          defaultValue={f.q ?? ""}
          placeholder="Name or admission no."
          aria-label="Search"
          className={`${sel} min-w-56`}
        />
        <button className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted">
          Search
        </button>
      </form>

      {/* min-w-0: a grid item grows to its table unless told it may shrink, so the table could not scroll (M7) */}
      <div className="relative min-w-0 overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm" data-testid="students">
          <thead>
            <tr className="text-left text-neutral-600">
              <th>Adm. no.</th>
              <th>Student</th>
              {multi && <th>Institution</th>}
              <th>Grade · division</th>
              <th>Type</th>
              <th className="text-right">Fee</th>
              <th>Enrolment</th>
              <th>Student</th>
              <th>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t" aria-current={r.id === opened?.enrolment.id ? "true" : undefined}>
                <td className="whitespace-nowrap">{r.admissionNo}</td>
                <td className="font-medium">{r.studentName}</td>
                {multi && <td>{r.institutionName}</td>}
                <td>
                  {r.gradeName} · {r.divisionName ?? tag("y", "none")}
                </td>
                <td>{r.admissionType === "new" ? "New" : r.admissionType === "re_registration" ? "Re-reg" : "—"}</td>
                <td className="text-right tabular-nums">
                  {r.fee === null ? "—" : r.fee.toLocaleString("en-US")}
                  {r.feeHint && <span className="block text-xs text-neutral-500">{r.feeHint}</span>}
                </td>
                <td>{enrolmentTag(r.enrolmentStatus)}</td>
                <td>{studentTag(r.studentStatus)}</td>
                <td>
                  <Link
                    prefetch={false}
                    href={`/students?${qs({ open: r.id })}#student`}
                    className="rounded-lg border border-input bg-card px-2.5 py-1 font-medium hover:bg-muted"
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
                <td colSpan={9} className="p-2 text-neutral-600">
                  No students match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {rows.length === LIST_CAP && (
          <p className="mt-2 text-xs text-neutral-600">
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
        />
      )}
    </section>
  );
}

async function Opened({
  o,
  canChange,
}: {
  o: NonNullable<Awaited<ReturnType<typeof studentRecord>>>;
  canChange: boolean;
}) {
  const id = o.enrolment.id;
  const [areas, photo] = await Promise.all([activeAreas(), signedUrl("photos", o.student.photoPath)]);
  const choices = statusChoices(o.enrolment.status);
  const save = (section: Section) => saveRecordAction.bind(null, id, section);
  const who = `${o.record.studentName} · AY ${o.yearLabel}`;
  return (
    <div id="student" className="grid gap-4" data-testid="opened">
      <div className="grid gap-4 md:grid-cols-2">
        {canChange && (
          <Box title="Change status" right={who} testId="change-status">
            {choices.length ? (
              <ActionForm action={changeStatusAction} submit="Update status" primary>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="version" value={o.enrolment.version} />
                <div className="grid w-full gap-3">
                  <Field label="Current">
                    <span className="py-1">{STATUS_LABEL[o.enrolment.status]}</span>
                  </Field>
                  <Field label="New status">
                    <select name="status" className={inputClass}>
                      {choices.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Effective date">
                    <input type="date" name="effectiveDate" defaultValue={today()} required className={inputClass} />
                  </Field>
                  <Field label="Reason">
                    <textarea name="reason" rows={2} placeholder="Required for withdrawn" className={inputClass} />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm">{STATUS_LABEL[o.enrolment.status]}: no further status change for this year.</p>
            )}
            <p className="mt-2 text-xs text-neutral-500">
              Status changes are a normal action (the client&apos;s &ldquo;update student status&rdquo;), so they
              aren&apos;t behind the switch.
            </p>
          </Box>
        )}
        <div className="grid content-start gap-4">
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
            <p className="mt-2 text-xs text-neutral-500">
              <b>Active</b> is what the sibling check looks for: an elder sibling must be an active student for the 10%
              to apply.
            </p>
          </Box>
        </div>
      </div>

      <h2 className="text-lg font-semibold" data-testid="record-title">
        {o.record.studentName}{" "}
        <span className="text-sm font-normal text-neutral-600">
          {o.student.admissionNo} · {o.institutionName} · {o.klass} · {enrolmentTag(o.enrolment.status)}{" "}
          {studentTag(o.student.status)}
        </span>
      </h2>
      <LockSection
        title="Photo"
        onSave={savePhotoAction.bind(null, id)}
        view={
          photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a 5-minute signed URL; next/image would cache it
            <img src={photo} alt={`Photo of ${o.record.studentName}`} className="h-32 w-auto rounded border" />
          ) : (
            <p className="text-sm">{tag("y", "Photo pending")}</p>
          )
        }
        fields={
          <Field label="Photo (JPEG, PNG or WebP, up to 2 MB)">
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required className={inputClass} />
          </Field>
        }
      />
      <RecordSections r={o.record} areas={areas} save={save} transport="shown" />
    </div>
  );
}
