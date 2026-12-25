import { eq, sql } from "drizzle-orm";
import { expect } from "vitest";
import { db } from "@/lib/db/client";
import { enrolment, payment, refund, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { recordPlanChange } from "@/lib/workflows/collection/fees";
import { busLines, lockPlan, setTransport } from "@/lib/workflows/collection/transport";
import { OLD_YEARS, RZG } from "./forms";

/** A payment written straight at the database, with the entry that puts it in a term (DR-36). */
export const insertPayment = (values: typeof payment.$inferInsert, term = 1) =>
  db().transaction(async (tx) => {
    const [p] = await tx.insert(payment).values(values).returning();
    const { enrolmentId, amount, createdBy } = p!;
    await tx.insert(termEntry).values({ enrolmentId, term, amount, kind: "payment", paymentId: p!.id, createdBy });
    return p!;
  });

/**
 * 2025–2026 at this institution for the student of `enrolmentId`: completed, with this much tuition and nothing paid.
 * The caller takes it away with the student's other enrolments.
 */
export async function owedBefore(enrolmentId: string, institutionId: string, owes: number) {
  const year = institutionId === RZG ? OLD_YEARS[1]! : OLD_YEARS[0]!;
  const [e] = await db().execute<{ id: string }>(sql`
    with g as (select id, program_id from grade where institution_id = ${institutionId} order by sequence, id limit 1),
      p as (insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from,
          term_months)
        select ${institutionId}, ${year}, id, 'new', now(), '2025-04-01', '{7,480,3584}' from g returning id),
      l as (insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select id, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, ${owes}::int, ${owes}::int, 0 from p)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, status_effective_date)
    select e.student_id, ${year}, ${institutionId}, g.program_id, g.id, 'new', '2025-04-01', p.id, 'completed', '2026-03-31'
    from enrolment e, g, p where e.id = ${enrolmentId} returning id`);
  return e!.id;
}

/** Cancels one the same way: what it put in the terms is taken out of them. */
export const cancelPayment = (id: string, set: Partial<typeof payment.$inferInsert>) =>
  db().transaction(async (tx) => {
    await tx
      .update(payment)
      .set({ cancelledAt: new Date(), ...set })
      .where(eq(payment.id, id));
    await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, payment_id, created_by)
      select enrolment_id, term, -amount, 'cancellation', payment_id, created_by from term_entry
      where payment_id = ${id} and kind = 'payment'`);
  });

/** A refund written straight at the database, with the entry that takes it out of its term. */
export const insertRefund = (values: typeof refund.$inferInsert) =>
  db().transaction(async (tx) => {
    const [r] = await tx.insert(refund).values(values).returning();
    const { enrolmentId, term, amount, createdBy } = r!;
    await tx
      .insert(termEntry)
      .values({ enrolmentId, term, amount: -amount, kind: "refund", refundId: r!.id, createdBy });
    return r!;
  });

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

/**
 * The child's bus billed for `ticks` alone, as Transportation's "Skip months" writes it: F2 no longer changes transport
 * (stage 3, DR-68).
 */
export async function busMonths(actorId: string, enrolmentId: string, ticks: number, reason: string) {
  return withActor(actorId, "fee_lines", async (tx) => {
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, enrolmentId)).for("no key update");
    const year = (await lockPlan(tx, e!.feePlanId))!;
    const [line] = await busLines(tx, e!.feePlanId);
    const change = { kind: "months", areaId: line!.areaId!, monthly: line!.amount, from: 0, ticks } as const;
    const { moved, summary } = await setTransport(tx, e!, year, change);
    if (moved) await recordPlanChange(tx, actorId, e!, summary, reason);
    return { ok: true as const };
  });
}
