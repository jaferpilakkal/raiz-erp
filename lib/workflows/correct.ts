import { and, eq, sql } from "drizzle-orm";
import {
  changeSummary,
  feeFingerprint,
  moveTicks,
  repriceChanges,
  repriceInput,
  type RepriceChanges,
} from "@/lib/applications/fee-plan";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { today } from "@/lib/db/applications";
import { engineDiscount, loadPlan } from "@/lib/db/fee-plan";
import { loadFeeStructure, NoTuitionRate } from "@/lib/db/fee-structure";
import { application, division, enrolment } from "@/lib/db/schema";
import { transportChild } from "@/lib/db/transport/child";
import { withActor } from "@/lib/db/with-actor";
import { refreshDocuments } from "@/lib/documents/refresh";
import { computeFeePlan, type FeeInput } from "@/lib/fees";
import { joinTicks } from "@/lib/fees/terms";
import type { CorrectInput } from "@/lib/validators/review";
import { needsReason, noteFeeChange } from "./collection/fees";
import { freezePlan } from "./fees";
import { lockForm } from "./form";
import { gradeRun } from "./review";
import { followStart } from "./transport/leaving";

/**
 * What the officer is shown before a re-price saves: the moving lines, the yearly totals, the division given up, and
 * whether a reason is needed.
 */
export type CorrectPreview = RepriceChanges & { fees: string; division: string | null; reason: boolean };
type CorrectError = {
  code: "not_found" | "closed" | "stale" | "invalid" | "no_fee_structure" | "check_fees" | "reason_needed";
  message: string;
  fields?: Record<string, string>;
  preview?: CorrectPreview;
};
export type CorrectResult = { ok: true; message?: string } | { ok: false; error: CorrectError };

const fail = (code: CorrectError["code"], message: string, more: Partial<CorrectError> = {}) =>
  ({ ok: false, error: { code, message, ...more } }) as const;

/**
 * Officer confirms after approval (owner decision 23 Nov 2026, "Option A", ADR-023): grade, admission type and date of
 * an approved form whose enrolment is still Approved or Enrolled. The admission number is for life; the institution and
 * year never change. A grade or type change re-prices the frozen plan from the sheet (repriceInput) and saves only once
 * the officer has seen the new fees (`seen`: the fingerprint of the plan shown) and, once payments have started, given
 * the reason; F2's activity says what changed. A grade change gives up the division, which belongs to the old grade, so
 * the student is Approved again and allocated anew. Every correction gives the letter a new version. One transaction
 * under the form's lock, at the version the officer opened.
 */
export async function correctApplication(actorId: string, id: string, input: CorrectInput): Promise<CorrectResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const a = await lockForm(tx, id);
    if (!a) return fail("not_found", "This form is not available to you.");
    if (a.status !== "approved") return fail("closed", "Only an approved form is corrected here.");
    if (a.version !== input.version)
      return fail("stale", "Someone else saved this form since you opened it. Reload the page to see their changes.");
    // not "for update": `followStart` locks a bus after it, and a transport note's foreign key holds its enrolment
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.applicationId, id)).for("no key update");
    if (!e || (e.status !== "approved" && e.status !== "enrolled"))
      return fail("closed", `This student is ${STATUS_LABEL[e?.status ?? "withdrawn"]}, so the record stays closed.`);

    const regrade = input.gradeId !== a.gradeId;
    const reprice = regrade || input.admissionType !== a.admissionType;
    if (!reprice && input.admissionDate === a.admissionDate) return { ok: true };
    const g = regrade ? await gradeRun(tx, a.institutionId, input.gradeId) : { programId: a.programId };
    if (!g) {
      const message = "Choose a grade this institution runs.";
      return fail("invalid", message, { fields: { gradeId: message } });
    }

    let plan: FeeInput | null = null;
    let note: { version: number; summary: string } | null = null;
    const dateMoved = input.admissionDate !== a.admissionDate;
    if (reprice || dateMoved) {
      const p = await loadPlan(tx, a, { structure: false }); // approved: the frozen plan alone
      // the ticks follow a moved admission date (plan M13, decision 11); a grade or type alone keeps them
      const joined = (date: string | null) => (date ? joinTicks(date, p.year) : undefined);
      const [from, to] = dateMoved ? [joined(a.admissionDate), joined(input.admissionDate)] : [];
      const moved = from && to ? { from, to } : undefined;
      let next: FeeInput;
      if (reprice) {
        let structure;
        try {
          structure = await loadFeeStructure(a.institutionId, a.academicYearId, input.gradeId, tx);
        } catch (err) {
          if (!(err instanceof NoTuitionRate)) throw err;
          return fail(
            "no_fee_structure",
            "There are no fees for this grade and year yet. Set them up in Masters → Fees.",
          );
        }
        next = repriceInput(
          p.year,
          p.rows,
          p.discounts.map(engineDiscount),
          structure,
          input.admissionType,
          moved?.to ?? joined(a.admissionDate),
          moved,
        );
      } else next = { ...p.input!, diff: { ...p.input!.diff, ...moveTicks(p.year, p.input!.diff!, moved) } };
      const was = computeFeePlan(p.input!);
      const after = computeFeePlan(next);
      const fees = feeFingerprint(after);
      // the officer checks the new fees only when a figure moves; moved ticks are saved either way (a 100% discount
      // hides them today, and they would bill the months before the join once it is taken off)
      const feesMoved = reprice || fees !== feeFingerprint(was);
      const ticks = (d: FeeInput["diff"]) => JSON.stringify([d?.months, d?.terms]);
      if (feesMoved || ticks(next.diff) !== ticks(p.input!.diff)) {
        const reason = await needsReason(tx, e.id); // once payments have started, whatever moves in the plan
        const unseen = (feesMoved || reason) && input.seen !== fees;
        if (unseen || (reason && !input.reason)) {
          const [d] =
            regrade && e.divisionId
              ? await tx.select({ name: division.name }).from(division).where(eq(division.id, e.divisionId))
              : [];
          const preview = { ...repriceChanges(was, after), fees, division: d?.name ?? null, reason };
          if (!unseen) {
            const message = "Give a reason: payments have started.";
            return fail("reason_needed", message, { fields: { reason: message }, preview });
          }
          return fail(
            "check_fees",
            input.seen
              ? "The new fees changed since you saw them. Check them again, tick the box and save."
              : 'Check the new fees below, tick "I have checked the new fees" and save again.',
            { preview },
          );
        }
        const what = [
          regrade && "grade",
          input.admissionType !== a.admissionType && "admission type",
          dateMoved && "admission date",
        ].filter(Boolean);
        plan = next;
        note = {
          version: p.plan!.version + 1, // what freezePlan makes it; the enrolment's lock keeps F2's saves out
          summary: [`Corrected ${what.join(", ")}`, changeSummary(was, after)].filter(Boolean).join(" · "),
        };
      }
    }

    await tx
      .update(application)
      .set({
        gradeId: input.gradeId,
        programId: g.programId,
        admissionType: input.admissionType,
        admissionDate: input.admissionDate,
        version: sql`${application.version} + 1`,
      })
      .where(eq(application.id, id));
    const rode = plan && dateMoved ? (await transportChild(e.id, tx))?.ticks : undefined;
    if (plan) await freezePlan(tx, { ...a, gradeId: input.gradeId, admissionType: input.admissionType }, plan);
    // its division belongs to the old grade (enrolment_division_fk): back to Approved, no division yet (screen 8)
    const unallocate = regrade && e.status === "enrolled";
    const moved = await tx
      .update(enrolment)
      .set({
        gradeId: input.gradeId,
        programId: g.programId,
        admissionType: input.admissionType,
        admissionDate: input.admissionDate,
        ...(unallocate && { status: "approved" as const, divisionId: null, allocatedBy: null, allocatedAt: null }),
        version: sql`${enrolment.version} + 1`,
      })
      .where(and(eq(enrolment.id, e.id), unallocate ? eq(enrolment.status, "enrolled") : undefined))
      .returning({ id: enrolment.id });
    if (!moved.length) throw new Error("correctApplication: the locked enrolment changed status");
    if (note) await noteFeeChange(tx, actorId, { enrolmentId: e.id, reason: input.reason ?? null, ...note });
    if (rode !== undefined) await followStart(tx, e.id, rode, today());
    await refreshDocuments(tx, e.id, "correction"); // the letter's next version, re-priced; the old cards stay as printed
    return unallocate
      ? {
          ok: true,
          message: "Saved. The student is back in Approved, no division yet: allocate them again (Divisions).",
        }
      : { ok: true };
  });
}
