// Money moved after it was paid (plan M14 decisions 2-5): carry now; refund and cancel come next in this file.
// Insert-only rows in one transaction (ADR-026); every action locks the enrolment, then the fee plan, the order
// `collectPayment` and the F2 saves take, so all money actions for one student queue.
import { and, eq, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { collectionScope } from "@/lib/db/collection";
import { loadPlan } from "@/lib/db/fee-plan";
import { enrolment, feePlan, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import type { CarryInput } from "@/lib/validators/collection";

export type CarryCode = "out_of_scope" | "no_next_term" | "not_overpaid";
export type CarryResult = { ok: true; carryId: string; amount: number } | { ok: false; code: CarryCode };
const refuse = (code: CarryCode): CarryResult => ({ ok: false, code });

/**
 * Moves the whole overpaid amount of a term to the next one: `carry_out` −x on the term, `carry_in` +x on the next,
 * one `carry_id`. No payment, no number, no VAT, no document (decision 2).
 */
export async function carryOverpaid(actor: AuthUser, input: CarryInput): Promise<CarryResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuse("out_of_scope");
  return withActor(actor.id, "carry", async (tx) => {
    const [e] = await tx
      .select({
        id: enrolment.id,
        institutionId: enrolment.institutionId,
        academicYearId: enrolment.academicYearId,
        gradeId: enrolment.gradeId,
        feePlanId: enrolment.feePlanId,
      })
      .from(enrolment)
      .where(and(scope, eq(enrolment.id, input.enrolmentId)))
      .for("update");
    if (!e || !authorize(actor, "fee.carry", { institutionId: e.institutionId }).ok) return refuse("out_of_scope");
    const term = input.term as number;
    if (term >= 3) return refuse("no_next_term");

    // the plan row is locked next, so a fee save or a payment in flight has committed before paid and totals are read
    const [fp] = await tx
      .select({ frozenAt: feePlan.frozenAt })
      .from(feePlan)
      .where(eq(feePlan.id, e.feePlanId))
      .for("update");
    if (!fp?.frozenAt) return refuse("not_overpaid");

    const { rows, input: feeIn } = await loadPlan(
      tx,
      {
        feePlanId: e.feePlanId,
        institutionId: e.institutionId,
        academicYearId: e.academicYearId,
        gradeId: e.gradeId,
        admissionType: "new",
        transportOptIn: false,
        areaId: "",
      },
      { structure: false },
    );
    // as studentFees: a plan with no tuition has nothing owed
    const totals = feeIn && rows.some((r) => r.kind === "tuition") ? computeFeePlan(feeIn).terms : [0, 0, 0];
    const [paidRow] = await tx
      .select({ sum: sql<number>`coalesce(sum(${termEntry.amount}), 0)::int` })
      .from(termEntry)
      .where(and(eq(termEntry.enrolmentId, e.id), eq(termEntry.term, term)));
    const overpaid = Math.max((paidRow?.sum ?? 0) - (totals[term - 1] ?? 0), 0);
    if (overpaid <= 0) return refuse("not_overpaid");

    const carryId = crypto.randomUUID();
    await tx.insert(termEntry).values([
      { enrolmentId: e.id, term, amount: -overpaid, kind: "carry_out" as const, carryId, createdBy: actor.id },
      { enrolmentId: e.id, term: term + 1, amount: overpaid, kind: "carry_in" as const, carryId, createdBy: actor.id },
    ]);
    return { ok: true, carryId, amount: overpaid };
  });
}
