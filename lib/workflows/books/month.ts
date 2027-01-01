// Bank match and month close (A8, plan M17 decision 10): the statement's lines ticked, each bank account matched for the
// month, then the month closed for good. Nothing at all can be dated in it after that (trigger).
import { and, eq } from "drizzle-orm";
import { countsOn, monthEnd } from "@/lib/books/dates";
import { entryLabel } from "@/lib/books/kinds";
import { move } from "@/lib/books/rules";
import { boxesOf, firstOpenDay } from "@/lib/db/books/day";
import { banksOf, matchOf, monthToClose } from "@/lib/db/books/month";
import type { Tx } from "@/lib/db/client";
import { bankMatch, bankMatchLine, bookLine, books, monthClose } from "@/lib/db/schema";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import type { BankLineInput, CloseMonthInput, FinishMatchInput, TickInput } from "@/lib/validators/books";
import { closeDays } from "./day";
import { openBooks, postEntry } from "./post";
import { done, fail, Refused, refused, run, type BooksResult } from "./run";

/** The match of the account's next month, held until the transaction ends; begun when nothing is ticked in it yet. */
async function nextMatch(
  tx: Tx,
  { institutionId, account, month }: { institutionId: string; account: string; month: string },
): Promise<string> {
  const bank = (await banksOf(tx, institutionId)).find((b) => b.id === account);
  if (!bank) throw new Refused("not_found", "Choose the bank account from the list.");
  if (bank.next !== month)
    throw new Refused(
      "order",
      bank.matchedTo && month <= bank.matchedTo
        ? `${formatMonth(month)} is matched already.`
        : "The months of an account are matched in order.",
    );
  const of = { accountId: account, month: `${month}-01` };
  await tx
    .insert(bankMatch)
    .values({ institutionId, ...of })
    .onConflictDoNothing();
  const [m] = await tx
    .select({ id: bankMatch.id })
    .from(bankMatch)
    .where(and(eq(bankMatch.accountId, account), eq(bankMatch.month, of.month)))
    .for("update");
  return m.id;
}

/** A line the statement shows, ticked; or its tick taken off again. */
export function tickLine(actorId: string, input: TickInput): Promise<BooksResult> {
  const { institutionId, account, month, line, on } = input;
  return run(actorId, "books", async (tx) => {
    const matchId = await nextMatch(tx, input);
    const { lines } = await matchOf(tx, institutionId, account, month);
    const found = lines.find((l) => l.id === line);
    if (!found) return fail("not_found", "That line is not in this month's match any more. Reload the page.");
    if (on && !found.ticked)
      await tx.insert(bankMatchLine).values({ institutionId, matchId, accountId: account, lineId: line });
    if (!on && found.ticked) await tx.delete(bankMatchLine).where(eq(bankMatchLine.lineId, line));
    return done;
  });
}

/** The month of one account is matched: what is ticked comes to the statement's closing balance, to the fils. */
export function finishMatch(actorId: string, input: FinishMatchInput, today: string): Promise<BooksResult> {
  const { institutionId, account, month, statement } = input;
  if (monthEnd(month) >= today)
    return Promise.resolve(fail("not_over", `${formatMonth(month)} is not over yet: match it once it is.`));
  return run(actorId, "books", async (tx) => {
    await openBooks(tx, institutionId); // an opening list being saved again is waited for, and then refused
    const matchId = await nextMatch(tx, input);
    const { carried, lines } = await matchOf(tx, institutionId, account, month);
    const ticked = lines.reduce((sum, l) => sum + (l.ticked ? l.fils : 0), carried);
    if (ticked !== statement)
      return fail(
        "difference",
        `The ticked lines come to ${formatFils(ticked)}, the statement to ${formatFils(statement)}. Tick what the statement shows, and add what only the statement has.`,
      );
    await tx
      .update(bankMatch)
      .set({ statementFils: statement, finishedBy: actorId, finishedAt: new Date() })
      .where(eq(bankMatch.id, matchId));
    return done;
  });
}

/** A charge or interest only the statement has: entered, and ticked at once. On a closed day it counts today, marked late. */
export function addBankLine(actorId: string, input: BankLineInput, today: string): Promise<BooksResult> {
  const { institutionId, account, month, kind, date, amount } = input;
  if (date.slice(0, 7) !== month) return Promise.resolve(fail("date", `Use a date in ${formatMonth(month)}.`));
  if (date > today) return Promise.resolve(fail("after_today", "The date is after today."));
  return run(actorId, "books", async (tx) => {
    const b = await openBooks(tx, institutionId);
    if (!b) return refused("books_not_started");
    const matchId = await nextMatch(tx, input);
    const { date: entryDate, late } = countsOn(date, today, b.closedTo);
    const bank = { account };
    const entryId = await postEntry(
      tx,
      { institutionId, kind, entryDate, late, invoiceDate: date, what: entryLabel(kind), createdBy: actorId },
      kind === "bank_charge" ? move(bank, { key: "bank_charges" }, amount) : move({ key: "others" }, bank, amount),
    );
    const [line] = await tx
      .select({ id: bookLine.id })
      .from(bookLine)
      .where(and(eq(bookLine.entryId, entryId), eq(bookLine.accountId, account)));
    await tx.insert(bankMatchLine).values({ institutionId, matchId, accountId: account, lineId: line.id });
    return done;
  });
}

/** The month is closed once its days are, nothing to check lacks a note, and every bank account is matched (§2.9). */
export function closeMonth(
  actorId: string,
  { institutionId, month }: CloseMonthInput,
  today: string,
): Promise<BooksResult> {
  const now = new Date();
  return run(actorId, "books", async (tx) => {
    // held for the writers, as a day's close
    const [b] = await tx
      .select({ goLive: books.goLive })
      .from(books)
      .where(eq(books.institutionId, institutionId))
      .for("update");
    if (!b) return refused("books_not_started");
    const next = await monthToClose(tx, institutionId, b.goLive, today);
    if (month < next.month) return fail("closed", `${formatMonth(month)} is closed already.`);
    if (month > next.month) return fail("earlier_open", `Close ${formatMonth(next.month)} first.`);
    if (!next.over) return fail("not_over", `${formatMonth(month)} is not over yet.`);
    if (next.openDay) return fail("day_open", `${formatDate(next.openDay)} is not closed yet.`);
    if (next.toCheck) return fail("to_check", "Something in To check has no note yet.");
    if (next.unmatched.length)
      return fail("unmatched", `Not matched yet: ${next.unmatched.map((u) => u.name).join(", ")}.`);
    if (next.salaries === "open")
      return fail("salaries_open", `HR has not finalized the salaries of ${formatMonth(month)} yet.`);

    // the last days with nothing to count close with it, or a fee recorded late would still be dated in them
    const first = await firstOpenDay(tx, institutionId, b.goLive);
    const last = monthEnd(month);
    if (first <= last) {
      const boxes = await boxesOf(tx, institutionId, last);
      await closeDays(
        tx,
        { actorId, institutionId, first, last, now },
        boxes.map((x) => ({ ...x, counted: x.shouldHold })),
      );
    }
    await tx.insert(monthClose).values({ institutionId, month: `${month}-01`, closedBy: actorId, closedAt: now });
    return done;
  });
}
