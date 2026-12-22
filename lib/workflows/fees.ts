import { and, eq, sql } from "drizzle-orm";
import { changedLines, freezeRows, lineKey, rowTarget, withRemoved } from "@/lib/applications/fee-plan";
import type { Tx } from "@/lib/db/client";
import { loadPlan } from "@/lib/db/fee-plan";
import { application, discount, enrolment, feePlan, feePlanLine } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { refreshDocuments } from "@/lib/documents/refresh";
import { SIBLING_DISCOUNT, type FeeInput } from "@/lib/fees";
import { EVERY_MONTH, joinTicks, keptTicks } from "@/lib/fees/terms";
import type { DiscountInput, FeesInput } from "@/lib/validators/fees";
import { lockForm, type Form } from "./form";

type FeeError = {
  code: "not_found" | "closed" | "stale" | "invalid" | "no_fee_structure";
  message: string;
  fields?: Record<string, string>;
};
export type FeeResult = { ok: true } | { ok: false; error: FeeError };

const OK: FeeResult = { ok: true };
const MESSAGE: Record<FeeError["code"], string> = {
  not_found: "This form is not available to you.",
  closed: "This form was rejected, so its fees can no longer change.",
  stale: "Someone changed these fees since you opened them. Reload the page to see their changes.",
  invalid: "Please check the highlighted fields.",
  no_fee_structure: "There are no fees for this grade and year yet. Set them up in Masters → Fees first.",
};
const APPROVED = "This student is approved. Fees and discounts are kept in Fee collection.";
const fail = (code: FeeError["code"], message = MESSAGE[code], fields?: Record<string, string>) =>
  ({ ok: false, error: { code, message, fields } }) as const;

/** The form's plan row, created by the first change (until then the plan is the structure itself, ADR-006). */
export async function ensurePlan(tx: Tx, a: Form): Promise<string> {
  if (a.feePlanId) return a.feePlanId;
  const [p] = await tx
    .insert(feePlan)
    .values({
      institutionId: a.institutionId,
      academicYearId: a.academicYearId,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
    })
    .returning({ id: feePlan.id });
  await tx.update(application).set({ feePlanId: p.id }).where(eq(application.id, a.id));
  a.feePlanId = p.id;
  return p.id;
}

/** Every saved plan change ends here: a new plan version and, once approved, the letter's new version (§4.7). */
async function bump(tx: Tx, planId: string) {
  await tx
    .update(feePlan)
    .set({ version: sql`${feePlan.version} + 1` })
    .where(eq(feePlan.id, planId));
  const [e] = await tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.feePlanId, planId));
  if (e) await refreshDocuments(tx, e.id);
}

/** The sibling discount row follows the verdict (data-model §6): Verified adds it, anything else removes it. */
export async function syncSiblingDiscount(tx: Tx, actorId: string, a: Form, verified: boolean) {
  if (!verified && !a.feePlanId) return;
  const planId = await ensurePlan(tx, a);
  const changed = verified
    ? await tx
        .insert(discount)
        .values({
          feePlanId: planId,
          kind: "sibling",
          name: SIBLING_DISCOUNT.name,
          percent: SIBLING_DISCOUNT.percent,
          flatAmount: SIBLING_DISCOUNT.flat,
          createdBy: actorId,
        })
        .onConflictDoNothing()
        .returning({ id: discount.id })
    : await tx
        .delete(discount)
        .where(and(eq(discount.feePlanId, planId), eq(discount.kind, "sibling")))
        .returning({ id: discount.id });
  if (changed.length) await bump(tx, planId);
}

/** Where fees may change: an open form only; a rejected or approved one is closed. */
async function openPlan(tx: Tx, id: string, version: number) {
  const a = await lockForm(tx, id);
  if (!a) return fail("not_found");
  if (a.status === "rejected") return fail("closed");
  if (a.status === "approved") return fail("closed", APPROVED); // approved on: fees live in Fee collection (M13 decision 9)
  // form, enrolment, then plan: collectPayment and correctApplication take the same order, so a save queues, never deadlocks
  await tx.select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.applicationId, id)).for("update");
  const p = await loadPlan(tx, a);
  if ((p.plan?.version ?? 0) !== version) return fail("stale");
  return { ok: true, a, p } as const;
}

/**
 * The fee list behind its switch (screen 6): changed amounts, ✕ taken or given back, one "+ Add fee" line. Only lines
 * the officer changed become theirs; the rest keep following the structure until approval (requirements §4.5).
 */
export async function saveFees(actorId: string, id: string, input: FeesInput): Promise<FeeResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const o = await openPlan(tx, id, input.version);
    if (!o.ok) return o;
    const { a, p } = o;
    if (!p.input) return fail("no_fee_structure");
    const frozen = !!p.plan?.frozenAt;
    const lines = withRemoved(p.input);
    const changes = changedLines(lines, input);
    // a frozen plan is never frozen again, so a row added to it takes the join date's ticks now; before approval the
    // read takes them from the date and term 1 is only a placeholder for the check (plan M11 decision 3)
    const join = frozen && a.admissionDate ? joinTicks(a.admissionDate, p.year) : undefined;
    const ticks = (basis: string) =>
      basis === "one_time" ? { term: join?.term ?? 1 } : { term: null, monthMask: join?.mask ?? EVERY_MONTH };
    // an added line keeps its own months or term (ADR-038): the officer's choice, else the fee type's, else all / Term 1;
    // the read combines them with the join date before approval, a frozen plan takes the combination now
    const chosen = (basis: string, months = EVERY_MONTH, term = 1) =>
      basis === "one_time"
        ? { term: Math.max(join?.term ?? 1, term) }
        : { term: null, monthMask: (join?.mask ?? EVERY_MONTH) & keptTicks(months, p.year) };

    let add: Omit<typeof feePlanLine.$inferInsert, "feePlanId"> | null = null;
    if (input.add?.type === "one_off") {
      const { label, basis, amount, months, term } = input.add;
      add = {
        kind: "adhoc",
        label,
        chargeBasis: basis,
        amount: amount!,
        standardAmount: null,
        ...chosen(basis, months, term),
      };
    } else if (input.add) {
      const t = p.live?.structure.feeTypes.find((f) => f.key === input.add!.type && f.appliesTo === "selected");
      if (!t || lines.some((l) => l.key === t.key))
        return fail("invalid", "Choose a fee type from the list.", { addType: "Choose a fee type from the list." });
      const amount = input.add.amount ?? t.amount;
      add = {
        kind: "fee_type",
        feeTypeId: t.key,
        label: t.label,
        chargeBasis: t.basis,
        ...chosen(t.basis, input.add.months ?? t.months, input.add.term ?? t.term),
        amount,
        standardAmount: t.amount,
        isOverridden: !frozen || amount !== t.amount, // before approval a selected fee type is in the plan only as a row
      };
    }
    if (!changes.length && !add) return OK;

    const planId = await ensurePlan(tx, a);
    const rowOf = new Map(p.rows.map((r) => [lineKey(r, p.rows), r]));
    for (const c of changes) {
      const line = lines.find((l) => l.key === c.key)!;
      const row = rowOf.get(c.key);
      if (line.kind === "adhoc") {
        // a one-off line is its own row: ✕ deletes it
        if (c.removed) await tx.delete(feePlanLine).where(eq(feePlanLine.id, row!.id));
        else await tx.update(feePlanLine).set({ amount: c.amount }).where(eq(feePlanLine.id, row!.id));
        continue;
      }
      const target = rowTarget(line, c, frozen);
      if (!target) {
        if (row) await tx.delete(feePlanLine).where(eq(feePlanLine.id, row.id));
      } else if (row) {
        await tx.update(feePlanLine).set(target).where(eq(feePlanLine.id, row.id));
      } else {
        await tx.insert(feePlanLine).values({
          feePlanId: planId,
          kind: line.kind,
          feeTypeId: line.kind === "fee_type" ? line.key : null,
          areaId: line.kind === "transport" ? a.areaId : null,
          label: line.label,
          chargeBasis: line.basis,
          ...ticks(line.basis),
          standardAmount: line.standardAmount,
          ...target,
        });
      }
    }
    if (add)
      await tx
        .insert(feePlanLine)
        .values({ ...add, feePlanId: planId, sortOrder: Math.max(-1, ...p.rows.map((r) => r.sortOrder)) + 1 });
    await bump(tx, planId);
    return OK;
  });
}

/** The officer discount (one in Phase 1). No name and nothing off clears it. */
export async function saveOfficerDiscount(actorId: string, id: string, input: DiscountInput): Promise<FeeResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const o = await openPlan(tx, id, input.version);
    if (!o.ok) return o;
    const cur = o.p.discounts.find((d) => d.kind === "officer");
    if (!input.name) {
      if (!cur) return OK;
      await tx.delete(discount).where(and(eq(discount.feePlanId, cur.feePlanId), eq(discount.kind, "officer")));
      await bump(tx, cur.feePlanId);
      return OK;
    }
    const values = { name: input.name, percent: input.percent, flatAmount: input.flat };
    if (cur && cur.name === values.name && cur.percent === values.percent && cur.flatAmount === values.flatAmount)
      return OK;
    const planId = await ensurePlan(tx, o.a);
    if (cur) await tx.update(discount).set(values).where(eq(discount.id, cur.id));
    else await tx.insert(discount).values({ ...values, feePlanId: planId, kind: "officer", createdBy: actorId });
    await bump(tx, planId);
    return OK;
  });
}

/**
 * Approval's freeze (data-model §6): every line, removed ones too, written with its standard amount; from now on the
 * plan never reads the structure again. `input` is the plan approval checked against the page: freezing it, not a
 * fresh load, keeps a Masters save that lands in between out of the frozen plan (ADR-017). It keeps the year's months
 * with it (ADR-050).
 */
export async function freezePlan(tx: Tx, a: Form, input: FeeInput) {
  const planId = await ensurePlan(tx, a);
  // a correction freezes again: the months skipped in Transportation stay with their area
  const kept = await tx
    .select({ areaId: feePlanLine.areaId, skipped: feePlanLine.skippedMask })
    .from(feePlanLine)
    .where(and(eq(feePlanLine.feePlanId, planId), eq(feePlanLine.kind, "transport")));
  await tx.delete(feePlanLine).where(eq(feePlanLine.feePlanId, planId));
  const rows = freezeRows(withRemoved(input)).map((r) => ({
    ...r,
    areaName: undefined, // the row stores the area's id
    feePlanId: planId,
    areaId: r.kind === "transport" ? (r.areaId ?? a.areaId) : null, // the first area is the form's, later ones their own
  }));
  const skippedMask = (r: (typeof rows)[number]) =>
    (r.kind === "transport" && kept.find((k) => k.areaId === r.areaId)?.skipped) || 0;
  if (rows.length) await tx.insert(feePlanLine).values(rows.map((r) => ({ ...r, skippedMask: skippedMask(r) })));
  await tx
    .update(feePlan)
    .set({
      frozenAt: new Date(),
      monthsFrom: input.year.startDate,
      termMonths: input.year.termMonths,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      version: sql`${feePlan.version} + 1`,
    })
    .where(eq(feePlan.id, planId));
  return planId;
}
