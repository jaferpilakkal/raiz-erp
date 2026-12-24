// The leaving certificate (stage 5, Y10): made by itself when a child leaves, and mailed once nothing is owed (Q42 B).
import { desc, eq } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { certificatesToMail } from "@/lib/db/certificates";
import { certified } from "@/lib/db/documents";
import { academicYear, enrolment } from "@/lib/db/schema";
import { certifyPlace } from "@/lib/documents/refresh";
import { emailOn } from "@/lib/email/mailer";
import { lastLeft } from "@/lib/years";
import { sendEmail } from "./email";

/**
 * The certificate of a child who has just left, for the place they were last at school in, at either institution: none
 * while a place is open (moving up, or next year alone given up), and none for a child who never came. `ended`: the
 * places this save has ended; a leaving before it has its certificate, which stays as it was printed. `reason` is written
 * on a year completed before, which had no leaving then. The caller holds the student. Returns the place.
 */
export async function certifyLeaver(tx: Tx, studentId: string, reason: string, ended: string[]) {
  const places = await tx
    .select({
      id: enrolment.id,
      status: enrolment.status,
      reason: enrolment.statusReason,
      endedOn: enrolment.statusEffectiveDate,
      startDate: academicYear.startDate,
      certified,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(eq(enrolment.studentId, studentId))
    .orderBy(desc(academicYear.startDate));
  if (!places.length || places.some((p) => p.status === "approved" || p.status === "enrolled")) return null;
  const last = lastLeft(places);
  if (last.startDate > last.endedOn! || (last.certified && !ended.includes(last.id))) return null;
  if (!last.reason) await tx.update(enrolment).set({ statusReason: reason }).where(eq(enrolment.id, last.id));
  await certifyPlace(tx, last.id);
  return last.id;
}

/**
 * The certificates still to be mailed, in the one queue of mail (stage 5, decision 8): those whose child owes nothing by
 * now (gap 23). The first one the mailbox refuses ends them for this run and waits at the back.
 */
export async function sendCertificates(run: { left: number }) {
  if (!emailOn() || run.left <= 0) return;
  for (const { enrolmentId } of await certificatesToMail(db())) {
    if (run.left <= 0) return;
    const r = await sendEmail({ kind: "leaving_certificate", enrolmentId }, null);
    if (r.state === "failed") return;
    if (r.state === "sent") run.left -= r.sent.length;
  }
}
