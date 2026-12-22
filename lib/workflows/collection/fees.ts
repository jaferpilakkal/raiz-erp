// F2 behind the switch (plan M13 decisions 3-7): the fee lines and the officer's discount of a student whose plan is
// frozen, one transaction each, with a reason once payments have started. Money rows are never touched (ADR-026).
import { and, eq, isNull, sql } from "drizzle-orm";
import { changeSummary } from "@/lib/applications/fee-plan";
import { authorize, type AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { collectionScope } from "@/lib/db/collection";
import { loadPlan } from "@/lib/db/fee-plan";
import { loadTransport } from "@/lib/db/fee-structure";
import { discount, enrolment, feeChangeNote, feePlan, feePlanLine, payment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { keepTransportFacts } from "@/lib/workflows/transport/facts";
import { refreshDocuments, type RefreshReason } from "@/lib/documents/refresh";
import { computeFeePlan } from "@/lib/fees";
import { billedMonths, joinTicks } from "@/lib/fees/terms";
import { formatAed } from "@/lib/format";
import type { DiscountInput, FeeLinesInput } from "@/lib/validators/collection";

export type FeeSaveCode =
  "out_of_scope" | "completed" | "not_frozen" | "stale" | "invalid" | "reason_needed" | "area_in_plan";
/** `changed: false` is a save that changed nothing: no version, no note. */
type Refusal = { ok: false; code: FeeSaveCode };
export type FeeSaveResult = { ok: true; version: number; changed: boolean } | Refusal;
const refuse = (code: FeeSaveCode): Refusal => ({ ok: false, code });
type Line = typeof feePlanLine.$inferInsert;

/** Locks enrolment then fee plan (the order collectPayment takes), so a save queues behind a payment, then checks the version. */
async function open(tx: Tx, actor: AuthUser, input: { enrolmentId: string; version: number }) {
  const scope = collectionScope(actor);
  if (!scope) return refuse("out_of_scope");
  const [e] = await tx
    .select({
      id: enrolment.id,
      status: enrolment.status,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
      gradeId: enrolment.gradeId,
      feePlanId: enrolment.feePlanId,
    })
    .from(enrolment)
    .where(and(scope, eq(enrolment.id, input.enrolmentId)))
    .for("update");
  if (!e || !authorize(actor, "fee.adjust", { institutionId: e.institutionId }).ok) return refuse("out_of_scope");
  if (e.status === "completed") return refuse("completed"); // a finished year's fees stay; its debts are still collected
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt, version: feePlan.version })
    .from(feePlan)
    .where(eq(feePlan.id, e.feePlanId))
    .for("update");
  if (!fp?.frozenAt) return refuse("not_frozen");
  if (fp.version !== input.version) return refuse("stale");
  const read = async () => {
    const p = await loadPlan(
      tx,
      { ...e, admissionType: "new", transportOptIn: false, areaId: "" },
      { structure: false },
    );
    return { ...p, result: computeFeePlan(p.input!) };
  };
  return { e, version: fp.version, read };
}

/** The reason is needed once the student has a payment that is not cancelled (decision 6). */
export async function needsReason(tx: Tx, enrolmentId: string) {
  const [p] = await tx
    .select({ id: payment.id })
    .from(payment)
    .where(and(eq(payment.enrolmentId, enrolmentId), isNull(payment.cancelledAt)))
    .limit(1);
  return !!p;
}

type Opened = Exclude<Awaited<ReturnType<typeof open>>, Refusal>;

/** A change of a frozen plan in words, with its reason: F2's activity. `version` is the plan's version the change made. */
export async function noteFeeChange(
  tx: Tx,
  actorId: string,
  n: { enrolmentId: string; version: number; summary: string; reason: string | null },
) {
  await tx.insert(feeChangeNote).values({
    enrolmentId: n.enrolmentId,
    feePlanVersion: n.version,
    summary: n.summary || "fees changed",
    note: n.reason || null,
    createdBy: actorId,
  });
}

/**
 * Version + 1, the note and the letter: the end of every change to a frozen plan (F2's saves, a withdrawal, a return). The caller
 * holds the enrolment and then the plan locked (the order collectPayment takes).
 */
export async function recordPlanChange(
  tx: Tx,
  actorId: string,
  e: { id: string; feePlanId: string },
  summary: string,
  reason: string | null,
  refresh: RefreshReason = "change",
) {
  const [{ version }] = await tx
    .update(feePlan)
    .set({ version: sql`${feePlan.version} + 1` })
    .where(eq(feePlan.id, e.feePlanId))
    .returning({ version: feePlan.version });
  await noteFeeChange(tx, actorId, { enrolmentId: e.id, version, summary, reason });
  await refreshDocuments(tx, e.id, refresh); // decision 8: before the first payment this re-prices the letter, after it the letter keeps its fees
  return version;
}

/** The end of every F2 save: the change in words, then `recordPlanChange`. */
async function finish(tx: Tx, actor: AuthUser, o: Opened, before: Plan["result"], head: string[], reason: string) {
  const summary = [...head, changeSummary(before, (await o.read()).result)].filter(Boolean).join(" · ");
  const version = await recordPlanChange(tx, actor.id, o.e, summary, reason);
  return { ok: true, version, changed: true } as const;
}
type Plan = Awaited<ReturnType<Opened["read"]>>;

/**
 * F2's fee lines behind the switch: per row the months ticked, the amount (not tuition's), each month's own figure
 * (any monthly line, tuition too: ADR-038) and the ✕ (one-time rows), and at most one added line. `today` (UAE date) decides the term or the months an added line starts in.
 */
export async function saveFeeLines(actor: AuthUser, input: FeeLinesInput, today: string): Promise<FeeSaveResult> {
  return withActor(actor.id, "fee_lines", async (tx) => {
    const o = await open(tx, actor, input);
    if ("ok" in o) return o;
    const before = await o.read();
    // a month the plan does not bill has no tick and no figure: a month the year gained later is not this child's
    const unbilled = ~billedMonths(before.year.termMonths);
    const byId = new Map(before.rows.map((r) => [r.id, r]));
    const updates: { id: string; set: Partial<Line> }[] = [];
    const seen = new Set<string>();
    for (const r of input.rows) {
      const row = byId.get(r.id);
      if (!row || seen.has(r.id)) return refuse("invalid");
      seen.add(r.id);
      const oneTime = row.chargeBasis === "one_time";
      const set: Partial<Line> = {};
      if (r.mask !== undefined) {
        if (oneTime || r.mask & unbilled) return refuse("invalid");
        if (r.mask !== row.monthMask) set.monthMask = r.mask;
        if (row.isRemoved && r.mask) set.isRemoved = false; // a line removed on screen 6 comes back by ticking its months
      }
      if (r.amount !== undefined) {
        if (row.kind === "tuition") return refuse("invalid"); // tuition moves by discount only
        if (r.amount !== row.amount) {
          set.amount = r.amount;
          set.isOverridden = row.standardAmount !== null && r.amount !== row.standardAmount;
        }
      }
      if (r.removed !== undefined) {
        if (r.removed && !oneTime) return refuse("invalid"); // a monthly line is emptied by unticking its months
        if (r.removed !== row.isRemoved) set.isRemoved = r.removed;
      }
      if (r.figures !== undefined) {
        if (oneTime) return refuse("invalid"); // a one-time fee has no months
        if (r.figures.some((f, b) => f !== null && unbilled & (1 << b))) return refuse("invalid");
        const figures = r.figures.some((f) => f !== null) ? r.figures : null; // all usual: no figures kept
        if (JSON.stringify(figures) !== JSON.stringify(row.monthAmounts)) set.monthAmounts = figures;
      }
      if (Object.keys(set).length) updates.push({ id: r.id, set });
    }

    let add: Line | null = null;
    const sortOrder = Math.max(-1, ...before.rows.map((r) => r.sortOrder)) + 1;
    const join = joinTicks(today, before.year);
    if (input.add && "months" in input.add && (input.add.months ?? 0) & unbilled) return refuse("invalid");
    if (input.add?.type === "particular") {
      const { label, basis, amount, months, term } = input.add;
      add = {
        feePlanId: o.e.feePlanId,
        kind: "adhoc",
        label,
        chargeBasis: basis,
        amount,
        standardAmount: null,
        sortOrder,
        // the officer's months or term (ADR-038), else this month to the year's last or this term
        ...(basis === "one_time" ? { term: term ?? join.term } : { monthMask: months ?? join.mask }),
      };
    } else if (input.add) {
      const { areaId } = input.add;
      if (before.rows.some((r) => r.kind === "transport" && r.areaId === areaId)) return refuse("area_in_plan");
      const rate = await loadTransport(o.e.institutionId, o.e.academicYearId, areaId, tx);
      if (!rate) return refuse("invalid"); // not a zone of this institution
      add = {
        feePlanId: o.e.feePlanId,
        kind: "transport",
        areaId,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: rate.monthly,
        standardAmount: rate.monthly,
        monthMask: input.add.months ?? join.mask,
        sortOrder,
      };
    }
    if (!updates.length && !add) return { ok: true, version: o.version, changed: false } as const;
    if (!input.reason && (await needsReason(tx, o.e.id))) return refuse("reason_needed");

    for (const u of updates) await tx.update(feePlanLine).set(u.set).where(eq(feePlanLine.id, u.id));
    if (add) await tx.insert(feePlanLine).values(add);
    // before the documents are made: the letter and the OT card print the enrolment's area
    const moved = (u: (typeof updates)[number]) => "monthMask" in u.set || "isRemoved" in u.set; // an amount moves no month
    if (add?.kind === "transport" || updates.some((u) => byId.get(u.id)!.kind === "transport" && moved(u)))
      await keepTransportFacts(tx, o.e, before.year, before.rows);
    return finish(tx, actor, o, before.result, [], input.reason);
  });
}

/** The officer's discount on F2 (no name and nothing off clears it); the sibling discount stays as frozen (decision 4). */
export async function saveDiscount(actor: AuthUser, input: DiscountInput): Promise<FeeSaveResult> {
  return withActor(actor.id, "discounts", async (tx) => {
    const o = await open(tx, actor, input);
    if ("ok" in o) return o;
    const before = await o.read();
    const cur = before.discounts.find((d) => d.kind === "officer");
    const { name, percent, flat } = input;
    const same = cur ? cur.name === name && cur.percent === percent && cur.flatAmount === flat : !name;
    if (same) return { ok: true, version: o.version, changed: false } as const;
    if (!input.reason && (await needsReason(tx, o.e.id))) return refuse("reason_needed");

    if (!name) await tx.delete(discount).where(eq(discount.id, cur!.id));
    else if (cur) await tx.update(discount).set({ name, percent, flatAmount: flat }).where(eq(discount.id, cur.id));
    else
      await tx
        .insert(discount)
        .values({ feePlanId: o.e.feePlanId, kind: "officer", name, percent, flatAmount: flat, createdBy: actor.id });
    const head = name
      ? `officer discount ${name} ${percent}%${flat ? ` + ${formatAed(flat)}` : ""}`
      : "officer discount removed";
    return finish(tx, actor, o, before.result, [head], input.reason);
  });
}
