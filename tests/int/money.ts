import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { db } from "@/lib/db/client";

/**
 * Money adds up (plan M12 decision 16, widened for M14 decision 11): Σ term_entry = Σ non-cancelled payments − Σ refunds
 * (carries net to zero), each non-cancelled payment's entries sum to its amount, and no term's paid is below 0.
 */
export async function assertMoneyHeld(enrolmentId: string) {
  const [r] = await db().execute<{ entries: number; held: number; bad: number; below: number }>(sql`
    select
      (select coalesce(sum(amount), 0)::int from term_entry where enrolment_id = ${enrolmentId}) as entries,
      (select coalesce(sum(amount), 0)::int from payment where enrolment_id = ${enrolmentId} and cancelled_at is null)
        - (select coalesce(sum(amount), 0)::int from refund where enrolment_id = ${enrolmentId}) as held,
      (select count(*)::int from payment p where p.enrolment_id = ${enrolmentId} and p.cancelled_at is null
        and p.amount <> (select coalesce(sum(amount), 0) from term_entry t where t.payment_id = p.id)) as bad,
      (select count(*)::int from (select 1 from term_entry where enrolment_id = ${enrolmentId}
        group by term having sum(amount) < 0) x) as below`);
  expect(r!.entries).toBe(r!.held);
  expect(r!.bad).toBe(0);
  expect(r!.below).toBe(0);
}

/**
 * Gives back the numbers that deleted test receipts and credit notes had, and starts every series of the institution
 * again: the next file expects the first number. Both are kept by trigger, so they go with the triggers off.
 */
export const clearNumbers = (institutionId: string) =>
  db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from number_counter where institution_id = ${institutionId}`);
    await tx.execute(sql`delete from issued_number i where i.institution_id = ${institutionId}
      and not exists (select 1 from payment p where p.institution_id = i.institution_id
        and i.number in (p.receipt_no, p.credit_note_no))
      and not exists (select 1 from refund r where r.institution_id = i.institution_id and r.credit_note_no = i.number)`);
  });
