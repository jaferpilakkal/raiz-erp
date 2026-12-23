// Paying online by Nomod (stage 4 PR 6, ADR-060). THE RULE: money Nomod says was paid is never lost, never counted
// twice and never guessed onto a child. Every path ends in receipts for exactly what was asked, or in "Payments to
// match".
//
// Lock order, here and everywhere it meets: the online payment's row (or its own new row), then the enrolments by their
// year's start and id (as transport changes and withdrawals), their fee plans in that order (as `collectPayment` and the
// F2 saves: enrolment, then plan), then the number counter and the books (`takePayment`). Nothing else takes an online
// payment's row, so no two can wait for each other.
import { randomBytes } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { and, asc, eq, sql } from "drizzle-orm";
import type { FamilyUser } from "@/lib/auth/family";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { collectionScope } from "@/lib/db/collection";
import { familyScope } from "@/lib/db/family/children";
import { familyOwed } from "@/lib/db/family/fees";
import { accountOf, hashToken, isUuid, onlineOf, payYears, type PayLink } from "@/lib/db/online";
import { rateLimit } from "@/lib/db/rate-limit";
import {
  academicYear,
  enrolment,
  feePlan,
  nomodEvent,
  onlinePayment,
  onlinePaymentPart,
  payLink,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { siteUrl } from "@/lib/env";
import { createCheckout, getCheckout, type Charge } from "@/lib/nomod";
import { sendEmail } from "@/lib/workflows/email";
import { takePayment, type CollectCode } from "./collect";
import { NoNumbersLeft } from "./numbers";

export type PayWhat = "month" | "all";
/** A family's login (all its children at one institution) or a payment link (one child's year). */
export type Asker = { family: FamilyUser } | { link: PayLink };
export type Back = { success: string; failure: string; cancelled: string };
export type StartResult =
  | { ok: true; url: string }
  | { ok: false; code: "busy" | "off" | "nothing" | "changed" | "unreachable"; message: string };

/** New checkouts an hour, for one family or one link; questions to Nomod an hour about one payment. */
const PER_HOUR = 10;
const CHECKS_PER_HOUR = 60;

/** What a child's year is asked for: "This month" or "Everything pending", as Fees shows them. */
export const amountOf = (o: { pending: number; toMonth: number }, what: PayWhat) =>
  what === "month" ? o.toMonth : o.pending;

const MESSAGE = {
  busy: "Too many tries. Wait an hour, then try again.",
  off: "Paying online is not open.",
  nothing: "Nothing is to pay now.",
  changed: "The amount has changed. Look at it again.",
  unreachable: "Nomod could not be reached. Nothing was taken. Try again.",
};
const stop = (code: keyof typeof MESSAGE): StartResult => ({ ok: false, code, message: MESSAGE[code] });

/**
 * Asks for a payment: the amounts are worked out here from the records, and the figure the payer saw only has to be
 * the same. The online payment and its parts are committed before Nomod is called, so whatever Nomod reports afterwards
 * has a row to meet; a failed call leaves a waiting row without a checkout.
 */
export async function startPayment(
  asker: Asker,
  input: { institutionId: string; what: PayWhat; amount: number },
  back: (paymentId: string) => Back,
  now = new Date(),
): Promise<StartResult> {
  const day = today(now);
  const { institutionId, what } = input;
  const family = "family" in asker ? asker.family : null;
  const who = family ? family.familyId : (asker as { link: PayLink }).link.tokenHash;
  if (!(await rateLimit("pay", who, PER_HOUR, 3600))) return stop("busy");
  const account = await accountOf(institutionId);
  if (!account?.nomod) return stop("off");
  const ids = family
    ? (await familyScope(family, day)).filter((y) => y.institutionId === institutionId).map((y) => y.enrolmentId)
    : [(asker as { link: PayLink }).link.enrolmentId];

  const actor = family?.userId ?? null;
  const made = await withActor(actor, "pay_online", async (tx) => {
    const years = (await payYears(ids, day, tx)).filter((y) => y.institutionId === institutionId);
    const owed = await familyOwed(years, day, tx);
    const parts = years.flatMap((y) => {
      const amount = amountOf(owed.get(y.enrolmentId)!, what);
      return amount > 0 ? [{ ...y, amount }] : [];
    });
    const total = parts.reduce((sum, p) => sum + p.amount, 0);
    if (!total) return "nothing" as const;
    if (total !== input.amount) return "changed" as const;
    const [p] = await tx
      .insert(onlinePayment)
      .values({
        institutionId,
        familyId: family?.familyId,
        what,
        amountFils: total * 100,
        source: family ? "login" : "link",
        askedBy: actor,
      })
      .returning({ id: onlinePayment.id });
    await tx.insert(onlinePaymentPart).values(
      parts.map(({ enrolmentId, academicYearId, amount }) => ({
        onlinePaymentId: p!.id,
        institutionId,
        enrolmentId,
        academicYearId,
        amount,
      })),
    );
    return { id: p!.id, total };
  });
  if (typeof made === "string") return stop(made);

  try {
    const checkout = await createCheckout(account.nomod, {
      reference: made.id,
      amountFils: made.total * 100,
      institution: account.name,
      back: back(made.id),
    });
    await withActor(actor, "pay_online", (tx) =>
      tx.update(onlinePayment).set({ checkoutId: checkout.id }).where(eq(onlinePayment.id, made.id)),
    );
    return { ok: true, url: checkout.url };
  } catch (e) {
    Sentry.captureException(e);
    return stop("unreachable");
  }
}

/** What Nomod says was paid. */
export type Paid = {
  amountFils: number;
  currency: string;
  chargeId: string | null;
  feeFils: number | null;
  paidAt: Date | null;
};
export type Settled = {
  /** The receipts made now, to be mailed once the transaction has committed. */
  receipts: string[];
  /** A charge other than the one already recorded on this payment: money of its own. */
  otherCharge: boolean;
};
const NOTHING: Settled = { receipts: [], otherCharge: false };

/** Nomod writes a charge's id as "ch_" and hex, or as a uuid: the two are one charge (as the unique index reads it). */
export const chargeKey = (id: string) => id.toLowerCase().replace(/^ch_/, "").replaceAll("-", "");

/** The institution's online payment that has this charge. */
async function byCharge(tx: Tx, institutionId: string, chargeId: string) {
  const [row] = await tx
    .select({ id: onlinePayment.id })
    .from(onlinePayment)
    .where(
      and(
        eq(onlinePayment.institutionId, institutionId),
        sql`replace(regexp_replace(lower(${onlinePayment.chargeId}), '^ch_', ''), '-', '') = ${chargeKey(chargeId)}`,
      ),
    );
  return row?.id ?? null;
}

class NotPlaced extends Error {
  constructor(readonly code: CollectCode) {
    super(code);
  }
}

type Locked = typeof enrolment.$inferSelect & { amount: number };

/** The parts asked for, their enrolments locked in everybody's order (year's start, then id), then their plans. */
async function lockParts(tx: Tx, id: string): Promise<Locked[]> {
  const parts = await tx
    .select({ enrolmentId: onlinePaymentPart.enrolmentId, amount: onlinePaymentPart.amount })
    .from(onlinePaymentPart)
    .innerJoin(enrolment, eq(enrolment.id, onlinePaymentPart.enrolmentId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(eq(onlinePaymentPart.onlinePaymentId, id))
    .orderBy(asc(academicYear.startDate), asc(enrolment.id));
  const locked: Locked[] = [];
  for (const part of parts) {
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, part.enrolmentId)).for("update");
    locked.push({ ...e!, amount: part.amount });
  }
  for (const e of locked)
    await tx.select({ id: feePlan.id }).from(feePlan).where(eq(feePlan.id, e.feePlanId)).for("update");
  return locked;
}

/**
 * A receipt for each part, by the counter's own code, in a savepoint: all of them or none. A part above what the child
 * owes, or a receipt that cannot be made, throws (`NotPlaced`, `NoNumbersLeft`) with nothing written.
 */
function collectParts(
  tx: Tx,
  parts: Locked[],
  money: { onlineId: string; reference: string; receivedOn: string },
  day: string,
  now: Date,
): Promise<string[]> {
  return tx.transaction(async (sp) => {
    const made: string[] = [];
    for (const e of parts) {
      const r = await takePayment(
        sp,
        e,
        { amount: e.amount, mode: "nomod", reference: money.reference, note: "", receivedOn: money.receivedOn },
        { online: money.onlineId },
        day,
        now,
      );
      if (!r.ok) throw new NotPlaced(r.code);
      made.push(r.documentId);
    }
    return made;
  });
}

/**
 * The only way to `paid`, in the caller's transaction. A payment that is not waiting only learns its charge and fee.
 * One that is, is collected for each child by the counter's own code, or goes whole to Payments to match: the amount
 * is not the one asked, a child's part is now above what that child owes, or no receipt can be made.
 */
async function settleIn(tx: Tx, id: string, paid: Paid, now: Date): Promise<Settled> {
  const [p] = await tx.select().from(onlinePayment).where(eq(onlinePayment.id, id)).for("update");
  if (!p) return NOTHING;
  // a charge already recorded on another payment is counted there, and never a second time here
  const holder = paid.chargeId ? await byCharge(tx, p.institutionId, paid.chargeId) : null;
  if (holder && holder !== id) return NOTHING;
  if (p.status !== "waiting") {
    if (p.chargeId && paid.chargeId && chargeKey(p.chargeId) !== chargeKey(paid.chargeId))
      return { receipts: [], otherCharge: true };
    const fill = {
      ...(!p.chargeId && paid.chargeId ? { chargeId: paid.chargeId } : {}),
      ...(p.feeFils === null && paid.feeFils !== null ? { feeFils: paid.feeFils } : {}),
    };
    if (Object.keys(fill).length) await tx.update(onlinePayment).set(fill).where(eq(onlinePayment.id, id));
    return NOTHING;
  }

  const day = today(now);
  // Nomod's time of the payment, never one still to come
  const paidAt = paid.paidAt && paid.paidAt <= now ? paid.paidAt : now;
  const reported = {
    paidAt,
    paidFils: paid.amountFils,
    currency: paid.currency,
    chargeId: paid.chargeId,
    feeFils: paid.feeFils,
  };
  const toMatch = async (why: "amount" | "above_pending" | "not_ready" | "no_charge") => {
    await tx
      .update(onlinePayment)
      .set({ status: "to_match", why, ...reported })
      .where(eq(onlinePayment.id, id));
    return NOTHING;
  };
  if (paid.currency !== "AED" || paid.amountFils !== p.amountFils) return toMatch("amount");
  // without its charge, a webhook that comes later and names no payment of ours would look like more money
  if (!paid.chargeId) return toMatch("no_charge");

  const locked = await lockParts(tx, id);
  const years = await payYears(
    locked.map((e) => e.id),
    day,
    tx,
  );
  const owed = await familyOwed(years, day, tx);
  // paid at the counter or re-priced meanwhile: each part against the figure of the kind that was asked, and nothing is
  // split by guess (gap 10, P12)
  const above = locked.some((e) => e.amount > amountOf(owed.get(e.id)!, p.what!));
  if (above || !locked.length) return toMatch("above_pending");

  let receipts: string[];
  try {
    const reference = paid.chargeId ?? p.checkoutId ?? p.id;
    receipts = await collectParts(tx, locked, { onlineId: id, reference, receivedOn: today(paidAt) }, day, now);
  } catch (e) {
    if (e instanceof NoNumbersLeft) return toMatch("not_ready");
    if (e instanceof NotPlaced) return toMatch(e.code === "over_balance" ? "above_pending" : "not_ready");
    throw e;
  }
  await tx
    .update(onlinePayment)
    .set({ status: "paid", ...reported })
    .where(eq(onlinePayment.id, id));
  return { receipts, otherCharge: false };
}

/** `settleIn` in a transaction of its own, with nobody as the actor. */
export const settleOnline = (id: string, paid: Paid, now = new Date()) =>
  withActor(null, "nomod", (tx) => settleIn(tx, id, paid, now));

/**
 * A webhook may name no time of payment; our checkout's charge may. Asked before anything is locked, only while the
 * payment waits; without an answer the day it arrived stands.
 */
async function paidTime(institutionId: string, charge: Charge): Promise<Date | null> {
  if (charge.paidAt || !charge.reference) return charge.paidAt;
  const p = await onlineOf(charge.reference);
  if (p?.institutionId !== institutionId || p.status !== "waiting" || !p.checkoutId) return null;
  const account = await accountOf(institutionId);
  if (!account?.nomod) return null;
  return getCheckout(account.nomod, p.checkoutId).then(
    (c) => c.paidAt,
    () => null,
  );
}

/**
 * A verified "charge.completed", in one transaction: the event once by Nomod's id (seen before: nothing), then the
 * settling, so a crash leaves neither and Nomod's next try does it. It is about the payment that has its charge, else
 * the one of ours its reference names at this institution, else it is new and waits to be matched.
 */
export async function receiveCharge(institutionId: string, event: Charge, now = new Date()): Promise<string[]> {
  const charge = { ...event, paidAt: await paidTime(institutionId, event) };
  return withActor(null, "nomod", async (tx) => {
    const fresh = await tx
      .insert(nomodEvent)
      .values({ institutionId, eventId: charge.eventId, type: "charge.completed", chargeId: charge.chargeId })
      .onConflictDoNothing()
      .returning({ eventId: nomodEvent.eventId });
    if (!fresh.length) return [];

    let id = await byCharge(tx, institutionId, charge.chargeId);
    if (!id && charge.reference && isUuid(charge.reference)) {
      const [own] = await tx
        .select({ id: onlinePayment.id })
        .from(onlinePayment)
        .where(and(eq(onlinePayment.institutionId, institutionId), eq(onlinePayment.id, charge.reference)));
      id = own?.id ?? null;
    }
    let why: "not_ours" | "twice" = "not_ours";
    if (id) {
      const settled = await settleIn(tx, id, charge, now);
      if (!settled.otherCharge) return settled.receipts;
      why = "twice";
    }
    await tx
      .insert(onlinePayment)
      .values({
        institutionId,
        source: "elsewhere",
        status: "to_match",
        why,
        amountFils: charge.amountFils,
        paidFils: charge.amountFils,
        currency: charge.currency,
        chargeId: charge.chargeId,
        feeFils: charge.feeFils,
        paidAt: charge.paidAt && charge.paidAt <= now ? charge.paidAt : now,
      })
      .onConflictDoNothing(); // the charge is recorded already
    return [];
  });
}

/** Three days: longer than a webhook is tried again. By the database's clock, as `askWaiting`. */
async function askedLongAgo(id: string) {
  const old = await db().execute(
    sql`select 1 from online_payment where id = ${id} and created_at < now() - interval '3 days'`,
  );
  return old.length > 0;
}

/**
 * Asks Nomod itself while a payment waits, by our own stored checkout id, and settles what it calls paid: the page a
 * payer comes back to, and the daily run, so a late or lost webhook costs nothing. One call; without an answer nothing
 * changes. A checkout Nomod calls expired or cancelled is noted, so the daily run stops asking; the payment stays
 * waiting, and a webhook that comes after all still settles it.
 */
export async function checkPayment(id: string, now = new Date()): Promise<string[]> {
  const p = await onlineOf(id);
  if (p?.status !== "waiting" || !p.checkoutId) return [];
  const account = await accountOf(p.institutionId);
  // a page somebody keeps reloading asks Nomod no more than this; it then only waits
  if (!account?.nomod || !(await rateLimit("pay-check", p.id, CHECKS_PER_HOUR, 3600))) return [];
  let checkout: Awaited<ReturnType<typeof getCheckout>>;
  try {
    checkout = await getCheckout(account.nomod, p.checkoutId);
  } catch (e) {
    Sentry.captureException(e);
    return [];
  }
  if (checkout.closed) {
    await withActor(null, "nomod", (tx) =>
      tx
        .insert(nomodEvent)
        .values({
          institutionId: p.institutionId,
          eventId: `closed:${p.checkoutId}`,
          type: `checkout.${checkout.closed}`,
        })
        .onConflictDoNothing(),
    );
  }
  if (!checkout.paid || (checkout.reference && checkout.reference !== p.id)) return [];
  // paid, but by no charge that is plain: the webhook names it. Once none can still come, a person looks at it
  if (!checkout.chargeId && !(await askedLongAgo(id))) return [];
  return (await settleOnline(id, { ...checkout, feeFils: null }, now)).receipts;
}

/** The daily run's share of it stops here, so the jobs after it get their time. */
const ASK_FOR_MS = 100_000;

/**
 * Nobody may ever come back, and a webhook can be lost: every payment still waiting on a checkout, made in the last 30
 * days and more than an hour ago, is asked about once, the newest first (old abandoned ones must not starve a new
 * one), and its receipts are mailed. One failing
 * never stops the others.
 */
export async function askWaiting(forMs = ASK_FOR_MS): Promise<void> {
  const until = Date.now() + forMs;
  const waiting = await db().execute<{ id: string }>(sql`
    select o.id from online_payment o
    where o.status = 'waiting' and o.checkout_id is not null
      and o.created_at between now() - interval '30 days' and now() - interval '1 hour'
      and not exists (select 1 from nomod_event e
        where e.institution_id = o.institution_id and e.event_id = 'closed:' || o.checkout_id)
    order by o.created_at desc, o.id`);
  for (const { id } of waiting) {
    if (Date.now() >= until) return;
    try {
      for (const documentId of await checkPayment(id))
        await sendEmail({ kind: "receipt", documentIds: [documentId] }, null);
    } catch (e) {
      Sentry.captureException(e);
    }
  }
}

export type MatchCode =
  "out_of_scope" | "decided" | "not_dirhams" | "not_asked" | "no_trn" | "over_balance" | "no_numbers_left";
export type MatchResult = { ok: true; receipts: string[] } | { ok: false; code: MatchCode | CollectCode };

/**
 * Gives a payment to match to a student (P12): the whole of it, by the counter's own code, with the right checked at
 * the payment's institution and the student in it. Two deciding at once queue on the payment's row: one wins.
 */
export async function matchPayment(
  actor: AuthUser,
  input: { id: string; enrolmentId: string },
  now = new Date(),
): Promise<MatchResult> {
  const scope = collectionScope(actor);
  if (!scope) return { ok: false, code: "out_of_scope" };
  try {
    return await withActor(actor.id, "match", async (tx): Promise<MatchResult> => {
      const [p] = await tx.select().from(onlinePayment).where(eq(onlinePayment.id, input.id)).for("update");
      if (!p || !authorize(actor, "fee.collect", { institutionId: p.institutionId }).ok)
        return { ok: false, code: "out_of_scope" };
      if (p.status !== "to_match") return { ok: false, code: "decided" };
      if (p.currency !== "AED" || p.paidFils! % 100) return { ok: false, code: "not_dirhams" };
      const [e] = await tx
        .select()
        .from(enrolment)
        .where(and(scope, eq(enrolment.id, input.enrolmentId), eq(enrolment.institutionId, p.institutionId)))
        .for("update");
      if (!e) return { ok: false, code: "out_of_scope" };
      const r = await takePayment(
        tx,
        e,
        {
          amount: p.paidFils! / 100,
          mode: "nomod",
          reference: p.chargeId ?? p.checkoutId ?? p.id,
          note: "",
          receivedOn: today(p.paidAt!),
        },
        { online: p.id },
        today(now),
        now,
      );
      if (!r.ok) return r; // every refusal comes before anything is written
      await tx
        .update(onlinePayment)
        .set({ status: "matched", decidedBy: actor.id, decidedAt: now })
        .where(eq(onlinePayment.id, p.id));
      return { ok: true, receipts: [r.documentId] };
    });
  } catch (e) {
    if (e instanceof NoNumbersLeft) return { ok: false, code: "no_numbers_left" };
    throw e;
  }
}

/**
 * "For the children it was paid for" (P12): a payment Raiz asked for, placed as it was asked: each part for its child,
 * by the counter's own code, refused above that child's balance, and nothing when one does not fit. Only where what was
 * paid is what was asked.
 */
export async function matchAsked(actor: AuthUser, id: string, now = new Date()): Promise<MatchResult> {
  const scope = collectionScope(actor);
  if (!scope) return { ok: false, code: "out_of_scope" };
  try {
    return await withActor(actor.id, "match", async (tx): Promise<MatchResult> => {
      const [p] = await tx.select().from(onlinePayment).where(eq(onlinePayment.id, id)).for("update");
      if (!p || !authorize(actor, "fee.collect", { institutionId: p.institutionId }).ok)
        return { ok: false, code: "out_of_scope" };
      if (p.status !== "to_match") return { ok: false, code: "decided" };
      const parts = await lockParts(tx, id);
      if (p.currency !== "AED" || p.paidFils !== p.amountFils || !parts.length) return { ok: false, code: "not_asked" };
      const day = today(now);
      const reference = p.chargeId ?? p.checkoutId ?? p.id;
      // a refusal rolls its savepoint back before it is caught below, so the status stays as it is
      const receipts = await collectParts(
        tx,
        parts,
        { onlineId: id, reference, receivedOn: today(p.paidAt!) },
        day,
        now,
      );
      await tx
        .update(onlinePayment)
        .set({ status: "matched", decidedBy: actor.id, decidedAt: now })
        .where(eq(onlinePayment.id, id));
      return { ok: true, receipts };
    });
  } catch (e) {
    if (e instanceof NoNumbersLeft) return { ok: false, code: "no_numbers_left" };
    if (e instanceof NotPlaced) return { ok: false, code: e.code };
    throw e;
  }
}

/** "Pay it back": whoever may refund has done it in Nomod and marks it here. */
export async function markPaidBack(
  actor: AuthUser,
  id: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; code: "out_of_scope" | "decided" }> {
  return withActor(actor.id, "paid_back", async (tx) => {
    const [p] = await tx.select().from(onlinePayment).where(eq(onlinePayment.id, id)).for("update");
    if (!p || !authorize(actor, "fee.refund", { institutionId: p.institutionId }).ok)
      return { ok: false as const, code: "out_of_scope" as const };
    if (p.status !== "to_match") return { ok: false as const, code: "decided" as const };
    await tx
      .update(onlinePayment)
      .set({ status: "paid_back", decidedBy: actor.id, decidedAt: now })
      .where(eq(onlinePayment.id, id));
    return { ok: true as const };
  });
}

const LINK_DAYS = 30;

/** "Payment link" on a fee account (P12): Raiz's own address for one child's year, good for 30 days. */
export async function createPayLink(
  actor: AuthUser,
  input: { enrolmentId: string; what: PayWhat },
  now = new Date(),
): Promise<{ ok: true; url: string } | { ok: false; code: "out_of_scope" | "off" | "nothing" }> {
  const scope = collectionScope(actor);
  if (!scope) return { ok: false, code: "out_of_scope" };
  const day = today(now);
  return withActor(actor.id, "pay_link", async (tx) => {
    const [e] = await tx
      .select()
      .from(enrolment)
      .where(and(scope, eq(enrolment.id, input.enrolmentId)));
    if (!e || !authorize(actor, "fee.collect", { institutionId: e.institutionId }).ok)
      return { ok: false as const, code: "out_of_scope" as const };
    if (!(await accountOf(e.institutionId, tx))?.nomod) return { ok: false as const, code: "off" as const };
    const owed = await familyOwed(await payYears([e.id], day, tx), day, tx);
    if (amountOf(owed.get(e.id)!, input.what) <= 0) return { ok: false as const, code: "nothing" as const };
    const token = randomBytes(32).toString("base64url");
    await tx.insert(payLink).values({
      tokenHash: hashToken(token),
      enrolmentId: e.id,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      what: input.what,
      until: new Date(now.getTime() + LINK_DAYS * 86_400_000),
      createdBy: actor.id,
    });
    return { ok: true as const, url: `${siteUrl()}/pay/${token}` };
  });
}
