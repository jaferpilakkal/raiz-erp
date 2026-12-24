// A child's page (P3, P10) for one year in the family's scope. The columns are named one by one: no identity number,
// office note, fee line or staff id is read.
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { latestDocument } from "@/lib/db/documents";
import { area, family, familyRequest, guardian, student } from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { classTeachers } from "@/lib/db/teachers/class";
import { reportCardsOf, timetableOf } from "@/lib/db/teachers/class-files";
import { studentRemarksOf } from "@/lib/db/teachers/student";
import { busLine } from "@/lib/db/transport/places";
import { formatYear } from "@/lib/format";
import { lastLeft } from "@/lib/years";
import { familyScope, isOpen, opensDocument } from "./children";
import { familyOwed } from "./fees";
import { leftOwed } from "./home";

/** The documents a parent may open: a letter, the cards, and once the child has left the leaving certificate. */
export const FAMILY_DOCUMENTS = [
  ["admission_letter", "Admission letter"],
  ["id_card", "ID card"],
  ["ot_card", "OT card"],
  ["leaving_certificate", "Leaving certificate"],
] as const;

/** Null for a year that is not this family's to see. */
export async function childPage({ familyId }: { familyId: string }, enrolmentId: string, day = today()) {
  const years = await familyScope({ familyId }, day);
  const y = years.find((o) => o.enrolmentId === enrolmentId);
  if (!y) return null;
  const own = years.filter((o) => o.studentId === y.studentId && o.institutionId === y.institutionId);
  const left = !own.some((o) => o.live);

  const [health, home, parents, remarks, reportCards, timetable, documents, requests, owed, school] = await Promise.all(
    [
      db()
        .select({
          conditions: student.healthConditions,
          allergies: student.healthAllergies,
          medication: student.healthMedication,
          notes: student.healthNotes,
        })
        .from(student)
        .where(eq(student.id, y.studentId))
        .then((r) => r[0]!),
      Promise.all([
        db().select({ villa: family.villaDetails }).from(family).where(eq(family.id, familyId)),
        y.areaId ? db().select({ name: area.name }).from(area).where(eq(area.id, y.areaId)) : [],
      ]).then(([[f], [a]]) => [a?.name, f?.villa].filter(Boolean).join(", ")),
      db()
        .select({ relation: guardian.relation, name: guardian.fullName, mobile: guardian.mobile })
        .from(guardian)
        .where(eq(guardian.familyId, familyId)),
      studentRemarksOf(y.studentId, y.institutionId),
      // of every year here, so this year's still shows once a next one is there; the year is named once there are two
      Promise.all(
        own.map(async (o) => {
          const year = own.length > 1 ? formatYear(o.yearLabel) : null;
          return (await reportCardsOf(o.enrolmentId)).map((c) => ({ ...c, year }));
        }),
      ).then((lists) => lists.flat()),
      // the class's timetable only while the child is in it
      y.live && y.divisionId ? timetableOf(y.divisionId) : null,
      Promise.all(
        FAMILY_DOCUMENTS.map(async ([kind, label]) => {
          const d = opensDocument(y, kind) ? await latestDocument(db(), enrolmentId, kind) : null;
          return d && { id: d.id, label };
        }),
      ).then((rows) => rows.filter((r) => r !== null)),
      // the family's requests about contacts, and this child's about health
      db()
        .select({
          id: familyRequest.id,
          about: familyRequest.about,
          ask: familyRequest.ask,
          askedAt: familyRequest.askedAt,
          outcome: familyRequest.outcome,
          reason: familyRequest.answerReason,
        })
        .from(familyRequest)
        .where(
          and(
            eq(familyRequest.familyId, familyId),
            or(isNull(familyRequest.studentId), eq(familyRequest.studentId, y.studentId)),
          ),
        )
        .orderBy(desc(familyRequest.askedAt), desc(familyRequest.id)),
      left ? familyOwed(own, day) : null,
      y.live ? schoolOf(y, day) : null,
    ],
  );

  const parent = (relation: "father" | "mother") => parents.find((p) => p.relation === relation) ?? null;
  return {
    year: y,
    /** The child has no year at school here any more: the head says when they left. */
    leftOn: left ? lastLeft(own).endedOn : null,
    owed: owed && leftOwed(own, owed),
    canAsk: isOpen(y),
    school,
    remarks: remarks.map(({ id, kind, text, fileName, addedAt, addedBy }) => ({ id, kind, text, fileName, addedAt, addedBy })), // prettier-ignore
    reportCards,
    timetable,
    documents,
    health,
    father: parent("father"),
    mother: parent("mother"),
    home,
    requests,
  };
}

/** The School part, for a year the child is at school in. */
async function schoolOf(y: Awaited<ReturnType<typeof familyScope>>[number], day: string) {
  const [teachers, absences, bus] = await Promise.all([
    y.divisionId ? classTeachers(y.divisionId, day) : null,
    absencesOf(y.enrolmentId, y.institutionId, day),
    // a withdrawal dated ahead still rides until its day; one who waits after the year's end has no bus to come
    busLine({ id: y.enrolmentId, uses: y.transport && !y.waits, until: y.transportUntil, status: "enrolled" }),
  ]);
  return { teachers, away: absences.figures.away, bus };
}
