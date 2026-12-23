// Collect fee (plan M12 decisions 3-8): one payment, split over the terms, inside one transaction (ADR-026, ADR-027).
import { and, eq, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { collectionScope } from "@/lib/db/collection";
import { receiptFacts } from "@/lib/db/documents";
import { loadPlan } from "@/lib/db/fee-plan";
import { document, enrolment, feePlan, institution, payment, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { buildReceiptSnapshot, RECEIPT_TEMPLATE } from "@/lib/documents/receipt";
import { contentHash } from "@/lib/documents/letter";
import { computeFeePlan } from "@/lib/fees";
import { allocate, vatSplit } from "@/lib/fees/terms";
import type { CollectInput } from "@/lib/validators/collection";
import { postPayment } from "@/lib/workflows/books/fees";
import { openBooks } from "@/lib/workflows/books/post";
import { NoNumbersLeft, takeNumber } from "./numbers";

export type CollectCode = "out_of_scope" | "invalid" | "no_trn" | "no_cheques" | "over_balance" | "no_numbers_left";
export type CollectResult =
  | { ok: true; paymentId: string; documentId: string; receiptNo: string; split: [number, number, number] }
  | { ok: false; code: CollectCode };
const refuse = (code: CollectCode): CollectResult => ({ ok: false, code });

/**
 * Where an enrolment stands in its terms: what each owes (the frozen plan's totals, none without tuition), what is
 * paid, what is still owed per term and in all. The caller holds the enrolment and its plan locked. Shared with the
 * go-live import, which splits money over the terms the same way.
 */
export async function termPosition(
  tx: Tx,
  e: { id: string; institutionId: string; academicYearId: string; gradeId: string; feePlanId: string },
) {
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
  // a plan with no tuition has nothing to collect (as studentFees)
  const totals = feeIn && rows.some((r) => r.kind === "tuition") ? computeFeePlan(feeIn).terms : [0, 0, 0];
  const paidRows = await tx
    .select({ term: termEntry.term, sum: sql<number>`sum(${termEntry.amount})::int` })
    .from(termEntry)
    .where(eq(termEntry.enrolmentId, e.id))
    .groupBy(termEntry.term);
  const paid = [1, 2, 3].map((t) => paidRows.find((r) => r.term === t)?.sum ?? 0) as [number, number, number];
  const owed = totals.map((t, i) => Math.max(0, t - paid[i]!)) as [number, number, number];
  const balance = totals.reduce((a, t) => a + t, 0) - paid.reduce((a, p) => a + p, 0);
  return { totals: totals as [number, number, number], paid, owed, balance };
}

/**
 * `today` (UAE date) bounds Received on; `now` is the instant the row is made at, which the database checks that date
 * against, so a test can run on a date other than the machine's. Every refusal comes before the number is taken.
 */
export async function collectPayment(
  actor: AuthUser,
  input: CollectInput,
  today: string,
  now = new Date(),
): Promise<CollectResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuse("out_of_scope");
  try {
    return await withActor(actor.id, "collect", async (tx) => {
      // the row lock queues two payments for one student, so the second sees what the first paid (decision 3)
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
      if (!e || !authorize(actor, "fee.collect", { institutionId: e.institutionId }).ok) return refuse("out_of_scope");
      return takePayment(tx, e, input, { staff: actor.id }, today, now);
    });
  } catch (err) {
    if (err instanceof NoNumbersLeft) return refuse("no_numbers_left"); // the transaction rolled back
    throw err;
  }
}

/** Who took the money: a member of staff at the counter, or an online payment (no staff member at all). */
export type Taker = { staff: string } | { online: string };

/**
 * The counter's collecting, in the caller's transaction with the enrolment row locked and the caller's right checked:
 * the number, the split over the terms oldest first, the VAT, the receipt and the books. Paying online takes its money
 * through this too (lib/workflows/collection/online.ts). Throws `NoNumbersLeft`: the caller's transaction, or its
 * savepoint, must roll back.
 */
export async function takePayment(
  tx: Tx,
  e: { id: string; institutionId: string; academicYearId: string; gradeId: string; feePlanId: string },
  input: Omit<CollectInput, "enrolmentId">,
  by: Taker,
  today: string,
  now: Date,
): Promise<CollectResult> {
  const createdBy = "staff" in by ? by.staff : null;
  if (input.receivedOn > today) return refuse("invalid");
  const [inst] = await tx.select({ trn: institution.trn }).from(institution).where(eq(institution.id, e.institutionId));
  if (!inst?.trn?.trim()) return refuse("no_trn");
  // a cheque waits in the books until it clears, so it needs them (M17 decision 7)
  if (input.mode === "cheque") {
    const b = await openBooks(tx, e.institutionId);
    if (!b || input.receivedOn < b.goLive) return refuse("no_cheques");
  }

  // a screen 6 save commits only after it has updated this row, so holding it here keeps the plan's lines and
  // discounts from changing between the reads below; an unfrozen plan has nothing to collect
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt })
    .from(feePlan)
    .where(eq(feePlan.id, e.feePlanId))
    .for("update");
  if (!fp?.frozenAt) return refuse("over_balance");

  const { owed, balance } = await termPosition(tx, e);
  if (input.amount > balance) return refuse("over_balance");
  const split = allocate(input.amount, owed);

  const receiptNo = await takeNumber(tx, {
    institutionId: e.institutionId,
    kind: "receipt",
    on: input.receivedOn,
  });
  const [p] = await tx
    .insert(payment)
    .values({
      enrolmentId: e.id,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      amount: input.amount,
      receivedOn: input.receivedOn,
      mode: input.mode,
      reference: input.reference || null,
      note: input.note || null,
      receiptNo,
      ...vatSplit(input.amount),
      createdBy,
      onlinePaymentId: "online" in by ? by.online : null,
      createdAt: now,
    })
    .returning({ id: payment.id });
  await tx.insert(termEntry).values(
    split.flatMap((amount, i) =>
      amount > 0
        ? [
            {
              enrolmentId: e.id,
              term: i + 1,
              amount,
              kind: "payment" as const,
              paymentId: p!.id,
              createdBy,
            },
          ]
        : [],
    ),
  );
  // the receipt: a snapshot of this moment, never versioned (ADR-026)
  const snapshot = buildReceiptSnapshot(await receiptFacts(tx, p!.id));
  const [d] = await tx
    .insert(document)
    .values({
      enrolmentId: e.id,
      kind: "receipt",
      version: 1,
      snapshot,
      contentHash: contentHash(snapshot),
      templateVersion: RECEIPT_TEMPLATE,
      reason: "payment",
      paymentId: p!.id,
    })
    .returning({ id: document.id });
  await postPayment(tx, p!.id, today);
  return { ok: true, paymentId: p!.id, documentId: d!.id, receiptNo, split };
}
