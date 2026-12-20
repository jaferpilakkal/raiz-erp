// HR's money in the books: what a finalized run posts, and what an institution's books take from HR when they start.
// The advances paid out before their first day stand on the opening list (DR-65); all that happened since comes in as if
// they had been there (DR-14). Accounts' own functions write there; the items they return are kept here.
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { advancesOn, salariesOf } from "@/lib/books/opening";
import { entry, total, type Line, type Open, type Place } from "@/lib/books/rules";
import { openItems, typedSalaries } from "@/lib/db/books/add";
import type { Tx } from "@/lib/db/client";
import { paidAdvances } from "@/lib/db/hr/salaries";
import { itsPerson } from "@/lib/db/hr/staff";
import {
  salaryAdvance,
  salaryAdvancePart,
  salaryLine,
  salaryPaid,
  salaryRun,
  staffEmployment,
  staffMember,
} from "@/lib/db/schema";
import { formatMonth } from "@/lib/format";
import { bankPlace } from "@/lib/workflows/books/fees";
import { partyOfStaff } from "@/lib/workflows/books/party";
import { payOutAdvance, paySalaries, postOverpaid, postSalaryMonth } from "@/lib/workflows/books/people";

type By = { institutionId: string; createdBy: string };

/**
 * The first thing in every save of HR's money, of the books' start and of their opening list: one at a time, so that
 * each sees what the one before it wrote. Started in between, books would miss what HR was just saving.
 */
export const oneAtATime = (tx: Tx) => tx.execute(sql`lock table ${salaryRun} in share row exclusive mode`);

/** What an entry of a month's salaries is called. */
export const monthOf = (month: string, n: number) => `${formatMonth(month)}, ${n} ${n === 1 ? "person" : "people"}`;
export const lastOf = (name: string) => `${name}, last salary`;

/** A finalized run's expense on `day`, with each advance it takes back. Returns the Salaries to pay it leaves, if any. */
export async function postRun(
  tx: Tx,
  by: By,
  { month, what, pay, taken }: { month: string; what: string; pay: number; taken: { id: string; fils: number }[] },
  day: string,
): Promise<string | null> {
  const ids = taken.map((a) => a.id);
  const items = ids.length
    ? await tx
        .select({ id: salaryAdvance.id, item: salaryAdvance.itemId })
        .from(salaryAdvance)
        .where(inArray(salaryAdvance.id, ids))
    : [];
  const itemOf = new Map(items.map((a) => [a.id, a.item]));
  const recovered: Open[] = [];
  let gross = pay;
  for (const { id, fils } of taken) {
    const item = itemOf.get(id);
    if (item) recovered.push({ item, fils });
    else gross -= fils; // a debt the books never heard of: to them the month simply cost less
  }
  return gross > 0 ? postSalaryMonth(tx, { ...by, month, what, gross, recovered }, day) : null;
}

/**
 * A run's salaries paid: off the Salaries to pay it left, or, for one finalized before the books started, off what the
 * opening list holds of that month (DR-13). What the list lacks comes off Opening balances, as if it had been typed: the
 * list cannot be saved again for ever.
 */
export async function postPaid(
  tx: Tx,
  by: By,
  { item, month, date, from }: { item: string | null; month: string; date: string; from: Line[] },
) {
  const paid = total(from);
  if (!paid) return;
  let off: Open[] = item ? [{ item, fils: paid }] : [];
  if (!item) {
    const { typed } = await typedSalaries(tx, by.institutionId, await openItems(tx, by.institutionId));
    off = salariesOf(month, paid, typed);
  }
  const owed = entry(...off.map((o): [Place, number] => [{ item: o.item }, o.fils]), [
    { key: "opening" },
    paid - total(off),
  ]);
  await paySalaries(tx, { ...by, owed, what: formatMonth(month), date, from });
}

/**
 * The advances paid out before the books start, as open items of the opening list. `again` when the books have started
 * and the list is saved once more: what has been taken back since then the books never heard of.
 */
export async function openingAdvances(tx: Tx, institutionId: string, goLive: string, again: boolean) {
  const of: { id: string; itemId: string; line: Line }[] = [];
  for (const a of advancesOn(await paidAdvances(tx, institutionId), goLive, again)) {
    const partyId = await partyOfStaff(tx, institutionId, a.staffId);
    const itemId = randomUUID();
    const opens = { id: itemId, key: "people_owe", what: "Salary advance", partyId } as const;
    of.push({ id: a.id, itemId, line: { at: { opens }, fils: a.left } });
  }
  return of;
}

/** From now on what is left of an advance is what its item in the books says, however it is paid back. */
export async function tieAdvances(tx: Tx, of: { id: string; itemId: string }[]) {
  for (const { id, itemId } of of) await tx.update(salaryAdvance).set({ itemId }).where(eq(salaryAdvance.id, id));
}

/**
 * HR's money since the books' first day, through the functions that post it from then on: advances paid out, runs
 * finalized, salaries paid. Nobody was asked which account it left: by hand it was the cash, else the bank while there
 * is one, else To check.
 */
export async function bringIn(tx: Tx, by: By, goLive: string): Promise<void> {
  const { institutionId } = by;
  const bank = (what: string): Promise<Place> => bankPlace(tx, institutionId, { what });

  const advances = await tx
    .select({
      id: salaryAdvance.id,
      fils: salaryAdvance.fils,
      date: sql<string>`${salaryAdvance.paidOn}`,
      staffId: staffEmployment.staffId,
    })
    .from(salaryAdvance)
    .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
    .where(and(eq(salaryAdvance.institutionId, institutionId), gte(salaryAdvance.paidOn, goLive)))
    .orderBy(salaryAdvance.paidOn, salaryAdvance.paidAt, salaryAdvance.id);
  for (const { id, staffId, ...a } of advances) {
    const partyId = await partyOfStaff(tx, institutionId, staffId);
    const itemId = await payOutAdvance(tx, { ...by, ...a, partyId, from: await bank("Salary advance") });
    await tieAdvances(tx, [{ id, itemId: itemId! }]);
  }

  const runs = await tx
    .select({
      id: salaryRun.id,
      kind: salaryRun.kind,
      month: sql<string>`to_char(${salaryRun.month}, 'YYYY-MM')`,
      finalizedOn: salaryRun.finalizedOn,
      finalizedBy: salaryRun.finalizedBy,
    })
    .from(salaryRun)
    .where(and(eq(salaryRun.institutionId, institutionId), gte(salaryRun.finalizedOn, goLive)))
    .orderBy(salaryRun.finalizedAt, salaryRun.id);
  for (const r of runs) {
    const lines = await tx
      .select({
        id: salaryLine.id,
        pay: salaryLine.pay,
        carried: salaryLine.carried,
        staffId: staffMember.id,
        name: staffMember.fullName,
      })
      .from(salaryLine)
      .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(eq(salaryLine.runId, r.id));
    const ids = lines.map((l) => l.id);
    const taken = await tx
      .select({ id: salaryAdvancePart.advanceId, fils: salaryAdvancePart.fils })
      .from(salaryAdvancePart)
      .where(inArray(salaryAdvancePart.lineId, ids));
    const last = r.kind === "last" ? lines[0] : null;
    const what = last ? lastOf(last.name) : monthOf(r.month, lines.length);
    const pay = lines.reduce((sum, l) => sum + l.pay, 0);
    const its = { ...by, createdBy: r.finalizedBy ?? by.createdBy };
    const itemId = await postRun(tx, its, { month: r.month, what, pay, taken }, r.finalizedOn);
    if (itemId) await tx.update(salaryRun).set({ itemId }).where(eq(salaryRun.id, r.id));
    if (last && last.carried < 0) {
      const partyId = await partyOfStaff(tx, institutionId, last.staffId);
      await postOverpaid(tx, { ...its, partyId, fils: -last.carried, date: r.finalizedOn });
    }
  }

  const paid = await tx
    .select({
      item: salaryRun.itemId,
      month: sql<string>`to_char(${salaryRun.month}, 'YYYY-MM')`,
      date: salaryPaid.paidOn,
      paidBy: salaryPaid.paidBy,
      byHand: sql<number>`coalesce(sum(${salaryLine.net}) filter (where ${salaryLine.byHand}), 0)`.mapWith(Number),
      byFile: sql<number>`coalesce(sum(${salaryLine.net}) filter (where not ${salaryLine.byHand}), 0)`.mapWith(Number),
    })
    .from(salaryPaid)
    .innerJoin(salaryRun, eq(salaryRun.id, salaryPaid.runId))
    .innerJoin(salaryLine, eq(salaryLine.runId, salaryRun.id))
    .where(and(eq(salaryPaid.institutionId, institutionId), gte(salaryPaid.paidOn, goLive)))
    .groupBy(salaryRun.id, salaryPaid.runId)
    .orderBy(salaryPaid.paidOn, salaryPaid.paidAt, salaryRun.id);
  for (const { paidBy, byHand, byFile, ...p } of paid) {
    const from: Line[] = [
      ...(byFile ? [{ at: await bank(`Salaries, ${formatMonth(p.month)}`), fils: byFile }] : []),
      ...(byHand ? [{ at: { key: "cash" as const }, fils: byHand }] : []),
    ];
    await postPaid(tx, { ...by, createdBy: paidBy ?? by.createdBy }, { ...p, from });
  }
}
