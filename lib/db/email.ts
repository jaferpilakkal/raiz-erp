// What a mail needs to know, and what the screens say about the mails already sent (ADR-029; the owner's changes of
// 8 Dec 2026, PR 5). Reads only: `lib/workflows/email.ts` is the one writer of `email_send`.
import { and, desc, eq, inArray } from "drizzle-orm";
import { pgSchema, text, uuid } from "drizzle-orm/pg-core";
import { can, ROLES } from "@/lib/authz";
import { db } from "./client";
import {
  application,
  division,
  emailSend,
  enrolment,
  grade,
  guardian,
  institution,
  refundRequest,
  staffAccess,
  student,
  userProfile,
} from "./schema";

// Supabase Auth's own table, read for a staff member's address (never written, never migrated from here).
const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey(), email: text("email") });

/** A form before approval: the parents are the father's and the mother's address on the form itself. */
export async function formMail(applicationId: string) {
  const [a] = await db()
    .select({
      student: application.studentName,
      reference: application.reference,
      institution: institution.name,
      fatherEmail: application.fatherEmail,
      motherEmail: application.motherEmail,
    })
    .from(application)
    .innerJoin(institution, eq(institution.id, application.institutionId))
    .where(eq(application.id, applicationId));
  return a && { ...a, to: [a.fatherEmail, a.motherEmail] };
}

/** A student's year, by itself or by the form it came from: the name, the class and the guardians' addresses on file. */
export async function enrolmentMail(of: { enrolmentId: string } | { applicationId: string }) {
  const [e] = await db()
    .select({
      enrolmentId: enrolment.id,
      applicationId: enrolment.applicationId,
      institutionId: enrolment.institutionId,
      studentId: enrolment.studentId,
      student: student.fullName,
      institution: institution.name,
      grade: grade.name,
      division: division.name,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where("enrolmentId" in of ? eq(enrolment.id, of.enrolmentId) : eq(enrolment.applicationId, of.applicationId));
  if (!e) return null;
  const parents = await db()
    .select({ email: guardian.email })
    .from(guardian)
    .where(eq(guardian.studentId, e.studentId))
    .orderBy(guardian.relation);
  return { ...e, to: parents.map((p) => p.email) };
}

/** The parents' addresses on file for many students at once (F1's reminder, F2's and the Letter tab's state line). */
export async function parentAddresses(enrolmentIds: string[]) {
  const rows = enrolmentIds.length
    ? await db()
        .select({ enrolmentId: enrolment.id, email: guardian.email })
        .from(guardian)
        .innerJoin(enrolment, eq(enrolment.studentId, guardian.studentId))
        .where(inArray(enrolment.id, enrolmentIds))
        .orderBy(guardian.relation)
    : [];
  const out = new Map<string, string[]>();
  for (const r of rows) if (r.email?.trim()) out.set(r.enrolmentId, [...(out.get(r.enrolmentId) ?? []), r.email]);
  return out;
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
  // a Super Admin holds no grant row and is not mailed: the request waits on the page for whoever decides there
  const roles = ROLES.filter((role) => role !== "super_admin" && can[role].has("fee.refund"));
  const staff = await db()
    .select({ email: authUsers.email })
    .from(staffAccess)
    .innerJoin(userProfile, eq(userProfile.userId, staffAccess.userId))
    .innerJoin(authUsers, eq(authUsers.id, staffAccess.userId))
    .where(and(eq(staffAccess.institutionId, r.institutionId), inArray(staffAccess.role, roles), userProfile.isActive));
  return { ...r, to: staff.map((s) => s.email) };
}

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
