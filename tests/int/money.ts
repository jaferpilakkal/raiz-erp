import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { db } from "@/lib/db/client";

/** Money adds up (plan M12 decision 16): Σ term_entry = Σ non-cancelled payments, and each payment's entries sum to its amount. */
export async function assertMoneyHeld(enrolmentId: string) {
  const [r] = await db().execute<{ entries: number; held: number; bad: number }>(sql`
    select
      (select coalesce(sum(amount), 0)::int from term_entry where enrolment_id = ${enrolmentId}) as entries,
      (select coalesce(sum(amount), 0)::int from payment where enrolment_id = ${enrolmentId} and cancelled_at is null) as held,
      (select count(*)::int from payment p where p.enrolment_id = ${enrolmentId} and p.cancelled_at is null
        and p.amount <> (select coalesce(sum(amount), 0) from term_entry t where t.payment_id = p.id)) as bad`);
  expect(r!.entries).toBe(r!.held);
  expect(r!.bad).toBe(0);
}
