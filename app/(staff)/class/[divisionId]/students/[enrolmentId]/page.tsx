import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { AbsenceFields, AbsenceList } from "@/components/teachers/absences";
import { ReportCardList } from "@/components/teachers/class-files";
import { AddRemarkWindow, RemarkFields, RemarkList } from "@/components/teachers/remarks";
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { removeAbsencesAction, unlockAbsencesAction } from "@/lib/actions/absences";
import { addStudentRemarkAction, saveStudentRemarksAction, unlockStudentRemarksAction } from "@/lib/actions/teachers";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { absencesOf, absencesStamp } from "@/lib/db/teachers/absences";
import { classYear } from "@/lib/db/teachers/class";
import { reportCardsOf } from "@/lib/db/teachers/class-files";
import { classAccess } from "@/lib/db/teachers/classes";
import { classStudent, studentRemarksOf } from "@/lib/db/teachers/student";
import { formatClass, formatDate, formatPhone, MONTH_NAMES } from "@/lib/format";
import { remarksStamp } from "@/lib/workflows/teachers/remarks";

const TITLE = "Remarks and appreciations";
/** "2027-04-01" → "April 2027". */
const monthOf = (day: string) => `${MONTH_NAMES[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/** T7, a student as their class teacher sees one: never fees, payments, identity documents or the office's notes. */
export default async function ClassStudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ divisionId: string; enrolmentId: string }>;
  searchParams: Promise<{ dialog?: string | string[] }>;
}) {
  const [{ divisionId, enrolmentId }, { dialog }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (![divisionId, enrolmentId].every((id) => z.uuid().safeParse(id).success)) notFound();
  const day = today();
  const access = await classAccess(user, divisionId, day);
  if (!access) notFound();
  const s = await classStudent(divisionId, enrolmentId);
  if (!s) notFound();
  const [remarks, absences, year, reportCards] = await Promise.all([
    studentRemarksOf(s.studentId, s.institutionId),
    absencesOf(enrolmentId, s.institutionId, day),
    classYear(divisionId),
    reportCardsOf(enrolmentId),
  ]);
  const writes = access.as === "teacher";
  const here = `/class/${divisionId}/students/${enrolmentId}`;
  const klass = formatClass(s.gradeName, s.divisionName);
  const parent = (p: typeof s.father) => p && [p.name, p.mobile && formatPhone(p.mobile)].filter(Boolean).join(", ");

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={s.name}
        breadcrumb={[{ label: klass, href: `/class/${divisionId}` }, { label: s.name }]}
        meta={
          <MetaList>
            {s.admissionNo}
            {klass}
            {`${s.gender === "girl" ? "Girl" : "Boy"}, born ${formatDate(s.dob)}`}
          </MetaList>
        }
        actions={
          writes && (
            <Link href={`${here}?dialog=remark`} scroll={false} prefetch={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add remark
              <LinkPending />
            </Link>
          )
        }
      />
      <div className="grid max-w-2xl gap-6">
        <Section title="Parents">
          <DescriptionList
            inline
            items={[
              { label: "Father", value: parent(s.father) },
              { label: "Mother", value: parent(s.mother) },
              { label: "Home", value: [s.areaName, s.villaDetails].filter(Boolean).join(", ") },
            ]}
          />
        </Section>
        <Section title="Health">
          <div className="grid gap-3">
            <DescriptionList
              inline
              items={[
                { label: "Conditions", value: s.conditions },
                { label: "Allergies", value: s.allergies },
                { label: "Medication", value: s.medication },
                { label: "Notes", value: s.notes },
              ]}
            />
            <p className="text-xs text-muted-foreground">Kept by the office.</p>
          </div>
        </Section>
        <Section title="Student and school">
          <DescriptionList
            inline
            items={[
              { label: "Nationality", value: s.nationality },
              { label: "Photo", value: s.hasPhoto ? "Added" : null },
              { label: "Email", value: s.email },
              { label: "Previous school", value: [s.previousSchool, s.completedClass].filter(Boolean).join(", ") },
              { label: "Transport", value: s.transport ? "Yes" : "No" },
            ]}
          />
        </Section>
        <Section title="Report cards">
          <ReportCardList cards={reportCards} />
        </Section>
        <LockSection
          title={`Absences, ${monthOf(year.from)} to ${monthOf(year.to)}`}
          closed={!absences.rows.length}
          view={<AbsenceList figures={absences.figures} rows={absences.rows} />}
          fields={<AbsenceFields rows={absences.rows} seen={absencesStamp(absences.rows)} />}
          onSave={removeAbsencesAction.bind(null, divisionId, enrolmentId)}
          onUnlock={unlockAbsencesAction.bind(null, divisionId, enrolmentId)}
        />
        {writes ? (
          <LockSection
            title={TITLE}
            closed={!remarks.length}
            view={<RemarkList remarks={remarks} of="student" />}
            fields={<RemarkFields remarks={remarks} seen={remarksStamp(remarks)} />}
            onSave={saveStudentRemarksAction.bind(null, divisionId, enrolmentId)}
            onUnlock={unlockStudentRemarksAction.bind(null, divisionId, enrolmentId)}
          />
        ) : (
          <Section title={TITLE}>
            <RemarkList remarks={remarks} of="student" />
          </Section>
        )}
      </div>
      {dialog === "remark" && writes && (
        <AddRemarkWindow
          action={addStudentRemarkAction.bind(null, divisionId, enrolmentId)}
          notice={`${s.name.split(" ")[0]}’s parent sees this at once in their login.`}
          closeHref={here}
        />
      )}
    </Page>
  );
}
