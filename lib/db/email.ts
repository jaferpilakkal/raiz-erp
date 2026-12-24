// What a mail needs to know, and what the screens say about the mails already sent (ADR-029; the owner's changes of
// 8 Dec 2026, PR 5). Reads only: `lib/workflows/email.ts` is the one writer of `email_send`.
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { pgSchema, text, uuid } from "drizzle-orm/pg-core";
import { firstContact } from "@/lib/auth/family";
import { can, ROLES, type Action } from "@/lib/authz";
import { uniqueAddresses } from "@/lib/email/messages";
import { firstName } from "@/lib/families/labels";
import { db } from "./client";
import { keptYear, keptYearColumns } from "./fee-plan";
import { slipsOf } from "./hr/salaries";
import { today } from "./applications";
import { itsPerson, notLeft } from "./hr/staff";
import { askedChildren } from "./reregistration";
import {
  academicYear,
  application,
  area,
  division,
  emailSend,
  enrolment,
  family,
  familyLogin,
  familyRequest,
  feePlan,
  grade,
  guardian,
  institution,
  leaveRequest,
  reRegistration,
  refundRequest,
  salaryLine,
  salaryPaid,
  staffAccess,
  staffEmployment,
  staffMember,
  student,
  transportRequest,
  userProfile,
} from "./schema";

// Supabase Auth's own table, read for a staff member's address (never written, never migrated from here).
const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey(), email: text("email") });

/**
 * A form before approval: its own required Email ID and the mother's address (the owner, Q33, 9 Dec 2026: "Required
 * email id is better and mothers"); the father's is not written to.
 */
export async function formMail(applicationId: string) {
  const [a] = await db()
    .select({
      student: application.studentName,
      reference: application.reference,
      institution: institution.name,
      phone: institution.phone,
      email: application.email,
      motherEmail: application.motherEmail,
    })
    .from(application)
    .innerJoin(institution, eq(institution.id, application.institutionId))
    .where(eq(application.id, applicationId));
  return a && { ...a, to: [a.email, a.motherEmail] };
}

/**
 * A student's year, by itself or by the form it came from: the name, the class and the addresses on file, the
 * student's own (the form's required Email ID) and the mother's (Q33). With it, what the admission mail says.
 */
export async function enrolmentMail(of: { enrolmentId: string } | { applicationId: string }) {
  const [e] = await db()
    .select({
      enrolmentId: enrolment.id,
      applicationId: enrolment.applicationId,
      institutionId: enrolment.institutionId,
      familyId: student.familyId,
      student: student.fullName,
      email: family.loginEmail,
      institution: institution.name,
      phone: institution.phone,
      grade: grade.name,
      division: division.name,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where("enrolmentId" in of ? eq(enrolment.id, of.enrolmentId) : eq(enrolment.applicationId, of.applicationId));
  if (!e) return null;
  const parents = await parentsOf(e.familyId);
  return {
    ...e,
    to: [e.email, parents.find((p) => p.relation === "mother")?.email ?? null],
    contact: firstContact(parents),
    years: yearWords(e),
  };
}

/** "2027 to 2028", as the mails name a school year. */
const yearWords = (y: { startDate: string; endDate: string }) => {
  const [from, until] = [y.startDate.slice(0, 4), y.endDate.slice(0, 4)];
  return from === until ? from : `${from} to ${until}`;
};

const parentsOf = (familyId: string) =>
  db()
    .select({ relation: guardian.relation, fullName: guardian.fullName, email: guardian.email })
    .from(guardian)
    .where(eq(guardian.familyId, familyId));

/** A mail about the login alone: to the login email, from the institution of the family's newest year, an open one first. */
export async function familyMail(familyId: string) {
  const [f] = await db()
    .select({ email: family.loginEmail, institution: institution.name, phone: institution.phone })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(eq(student.familyId, familyId))
    .orderBy(
      desc(inArray(enrolment.status, ["approved", "enrolled"])),
      desc(academicYear.startDate),
      desc(enrolment.admissionDate),
    )
    .limit(1);
  return f && { ...f, contact: firstContact(await parentsOf(familyId)) };
}

/**
 * The question of re-registration to one family (Y3): the children of these rows who have still to answer, and may until
 * their last day, the eldest first, whose institution signs it. Null when none is left to ask about.
 */
export async function reregMail(familyId: string, ids: string[]) {
  const children = (await askedChildren(and(eq(student.familyId, familyId), inArray(reRegistration.id, ids))!)).filter(
    (c) => !c.answer && !c.placed && c.closes! >= today(),
  );
  const [eldest] = children;
  if (!eldest) return null;
  const [[f], parents] = await Promise.all([
    db()
      .select({ email: family.loginEmail, userId: familyLogin.userId })
      .from(family)
      .leftJoin(familyLogin, eq(familyLogin.familyId, family.id))
      .where(eq(family.id, familyId)),
    parentsOf(familyId),
  ]);
  return {
    to: [f!.email, parents.find((p) => p.relation === "mother")?.email ?? null],
    hasLogin: !!f!.email && !!f!.userId, // signing in asks for the login email
    facts: {
      institution: eldest.institution,
      phone: eldest.phone,
      contact: firstContact(parents),
      children: children.map((c) => firstName(c.name)),
      // two institutions may ask until different days: the first of them holds for every child
      until: children.map((c) => c.closes!).sort()[0]!,
      years: yearWords(eldest),
    },
  };
}

/** The addresses on file for many students at once, as `enrolmentMail` (F1's reminder, F2's and the Letter tab's line). */
export async function parentAddresses(enrolmentIds: string[]) {
  const rows = enrolmentIds.length
    ? await db()
        .select({ enrolmentId: enrolment.id, own: family.loginEmail, mother: guardian.email })
        .from(enrolment)
        .innerJoin(student, eq(student.id, enrolment.studentId))
        .innerJoin(family, eq(family.id, student.familyId))
        .leftJoin(guardian, and(eq(guardian.familyId, student.familyId), eq(guardian.relation, "mother")))
        .where(inArray(enrolment.id, enrolmentIds))
    : [];
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const to = uniqueAddresses([r.own, r.mother]);
    if (to.length) out.set(r.enrolmentId, to);
  }
  return out;
}

/** The staff of an institution with a role there that may do `action` and who have not left; a Super Admin holds no grant row and is not mailed. */
async function staffWho(action: Action, institutionId: string) {
  const roles = ROLES.filter((role) => role !== "super_admin" && can[role].has(action));
  const staff = await db()
    .select({ email: authUsers.email })
    .from(staffAccess)
    .innerJoin(userProfile, eq(userProfile.userId, staffAccess.userId))
    .innerJoin(authUsers, eq(authUsers.id, staffAccess.userId))
    .leftJoin(staffMember, eq(staffMember.userId, staffAccess.userId))
    .where(
      and(
        eq(staffAccess.institutionId, institutionId),
        inArray(staffAccess.role, roles),
        userProfile.isActive,
        notLeft(today()),
      ),
    );
  return staff.map((s) => s.email);
}

/** A refund request with who asked, and the staff who decide it: active, with a role there that may refund. */
export async function requestMail(requestId: string) {
  const [r] = await db()
    .select({
      enrolmentId: refundRequest.enrolmentId,
      institutionId: refundRequest.institutionId,
      term: refundRequest.term,
      amount: refundRequest.amount,
      requestedBy: userProfile.fullName,
      student: student.fullName,
      institution: institution.name,
    })
    .from(refundRequest)
    .innerJoin(enrolment, eq(enrolment.id, refundRequest.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, refundRequest.institutionId))
    .innerJoin(userProfile, eq(userProfile.userId, refundRequest.requestedBy))
    .where(eq(refundRequest.id, requestId));
  if (!r) return null;
  return { ...r, to: await staffWho("fee.refund", r.institutionId) };
}

/** An answered leave request, to the parents: null while it waits, and for one that was closed or taken back. */
export async function answerMail(requestId: string) {
  const [r] = await db().select().from(leaveRequest).where(eq(leaveRequest.id, requestId));
  if (r?.outcome !== "approved" && r?.outcome !== "rejected") return null;
  const e = await enrolmentMail({ enrolmentId: r.enrolmentId });
  if (!e) return null;
  return {
    to: e.to,
    enrolmentId: e.enrolmentId,
    familyId: e.familyId,
    facts: {
      student: e.student,
      institution: e.institution,
      phone: e.phone,
      from: r.fromDate,
      until: r.toDate,
      half: r.halfDay,
      approved: r.outcome === "approved",
      note: r.answerReason ?? undefined,
    },
  };
}

/** An answered transport request, to the parents: null while it waits, and for one that was closed or taken back. */
export async function transportMail(requestId: string) {
  const [r] = await db()
    .select({
      enrolmentId: transportRequest.enrolmentId,
      kind: transportRequest.kind,
      months: transportRequest.months,
      outcome: transportRequest.outcome,
      answerReason: transportRequest.answerReason,
      area: area.name,
      ...keptYearColumns,
    })
    .from(transportRequest)
    .innerJoin(enrolment, eq(enrolment.id, transportRequest.enrolmentId))
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .leftJoin(area, eq(area.id, transportRequest.areaId))
    .where(eq(transportRequest.id, requestId));
  if (r?.outcome !== "accepted" && r?.outcome !== "declined") return null;
  const e = await enrolmentMail({ enrolmentId: r.enrolmentId });
  return e && { ...r, ...e, year: keptYear(r) };
}

/** An answered change request, to the family: null while it waits, and for one that was closed or taken back. */
export async function changeAnswerMail(requestId: string, institutionId: string) {
  const [r] = await db().select().from(familyRequest).where(eq(familyRequest.id, requestId));
  if (r?.outcome !== "answered" && r?.outcome !== "declined") return null;
  const [[f], [by], [child], parents] = await Promise.all([
    db().select({ email: family.loginEmail }).from(family).where(eq(family.id, r.familyId)),
    db()
      .select({ institution: institution.name, phone: institution.phone })
      .from(institution)
      .where(eq(institution.id, institutionId)),
    r.studentId ? db().select({ name: student.fullName }).from(student).where(eq(student.id, r.studentId)) : [],
    parentsOf(r.familyId),
  ]);
  if (!f || !by) return null;
  return {
    to: [f.email, parents.find((p) => p.relation === "mother")?.email ?? null],
    familyId: r.familyId,
    facts: {
      ...by,
      contact: firstContact(parents),
      student: child?.name,
      about: r.about,
      approved: r.outcome === "answered",
      note: r.answerReason ?? undefined,
    },
  };
}

/** An institution and its HR, for the daily mail about staff documents. */
export async function hrMail(institutionId: string) {
  const [i] = await db().select({ institution: institution.name }).from(institution).where(eq(institution.id, institutionId)); // prettier-ignore
  return i && { ...i, to: await staffWho("hr.manage", institutionId) };
}

/** One person's paid salary slip and the email on their record. */
export async function slipMail(lineId: string) {
  const found = await slipsOf(lineId);
  const [l] = await db()
    .select({ email: staffMember.email, month: salaryLine.month })
    .from(salaryLine)
    .innerJoin(salaryPaid, eq(salaryPaid.runId, salaryLine.runId))
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(eq(salaryLine.id, lineId));
  if (!found || !l) return null;
  return { to: [l.email], month: l.month, institution: found.slips[0].snapshot.institution.name, slips: found.slips };
}
/** Everyone in a run who has an email, one mail each. */
export const slipLines = async (runId: string) =>
  (
    await db()
      .select({ id: salaryLine.id })
      .from(salaryLine)
      .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(and(eq(salaryLine.runId, runId), isNotNull(staffMember.email)))
  ).map((l) => l.id);

/** What the screen says about a document's mail: the newest attempt, who it reached and who it did not. */
export type SendState = { at: Date; sent: string[]; failed: string[] };

/** The newest attempt for each document (a receipt, or a letter version). One attempt's rows share one `sent_at`. */
export async function lastSends(documentIds: string[]) {
  const rows = documentIds.length
    ? await db()
        .select({ id: emailSend.documentId, to: emailSend.toAddress, status: emailSend.status, at: emailSend.sentAt })
        .from(emailSend)
        .where(inArray(emailSend.documentId, documentIds))
        .orderBy(desc(emailSend.sentAt), emailSend.toAddress)
    : [];
  const out = new Map<string, SendState>();
  for (const r of rows) {
    const s = out.get(r.id!) ?? { at: r.at, sent: [], failed: [] };
    if (r.at.getTime() !== s.at.getTime()) continue; // an earlier attempt
    (r.status === "sent" ? s.sent : s.failed).push(r.to);
    out.set(r.id!, s);
  }
  return out;
}
