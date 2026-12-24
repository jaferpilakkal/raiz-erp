// Which leaving certificates a family may have (stage 5, Y10): Q42 B, only once their child owes nothing.
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "./client";
import { leftBalances } from "./collection";
import { certified } from "./documents";
import { document, enrolment, student } from "./schema";

/** Of these children, all of whom have left, the ones who still owe something, for any year at either institution. */
async function owing(studentIds: string[], q: Db | Tx) {
  if (!studentIds.length) return new Set<string>();
  const years = await q
    .select({ id: enrolment.id, studentId: enrolment.studentId })
    .from(enrolment)
    .where(inArray(enrolment.studentId, studentIds));
  const balances = await leftBalances(
    years.map((y) => y.id),
    q,
  );
  return new Set(years.filter((y) => balances.get(y.id)! > 0).map((y) => y.studentId));
}

/**
 * The certificates that stand and were never mailed for this leaving (a correction is not mailed again), each child's
 * who owes nothing: those never tried first, then the ones refused longest ago. One of them alone with `enrolmentId`.
 */
export async function certificatesToMail(q: Db | Tx, enrolmentId?: string) {
  const mine = sql`from email_send m join document v on v.id = m.document_id
    where v.enrolment_id = ${enrolment.id} and v.kind = 'leaving_certificate'`;
  const rows = await q
    .select({ enrolmentId: enrolment.id, studentId: student.id, doc: document })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(
      and(
        enrolmentId ? eq(enrolment.id, enrolmentId) : undefined,
        eq(document.kind, "leaving_certificate"),
        sql`${document.version} = (select max(d.version) from document d where d.enrolment_id = ${enrolment.id} and d.kind = 'leaving_certificate')`,
        certified,
        ne(student.status, "active"),
        sql`not exists (select 1 ${mine} and m.status = 'sent' and v.version >= (select max(l.version) from document l
          where l.enrolment_id = ${enrolment.id} and l.kind = 'leaving_certificate' and l.reason = 'leaving'))`,
      ),
    )
    .orderBy(sql`(select max(m.sent_at) ${mine}) nulls first`, document.generatedAt, enrolment.id);
  const owed = await owing([...new Set(rows.map((r) => r.studentId))], q);
  return rows.filter((r) => !owed.has(r.studentId));
}
