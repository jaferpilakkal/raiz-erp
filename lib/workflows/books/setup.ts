// Setup (A10): the go-live date with the opening balances, the money accounts, the directors and the expense
// categories. Each save runs behind the 🔒 switch, in one transaction with the actor set (audit reason "unlock"); its
// action has authorized the actor.
import { and, eq, inArray, isNotNull, sum } from "drizzle-orm";
import { OPENING_KINDS } from "@/lib/books/opening";
import { opposite, type Line } from "@/lib/books/rules";
import { seenOf } from "@/lib/books/seen";
import { currentOpening } from "@/lib/db/books/setup";
import type { Tx } from "@/lib/db/client";
import { bankMatch, bookAccount, bookLine, bookParty, books, dayClose } from "@/lib/db/schema";
import type { MoneyAccountsInput, NamesInput, OpeningInput } from "@/lib/validators/books";
import { partyNamed, personNamed } from "./party";
import { linesOf, postEntry } from "./post";
import { done, fail, run, type BooksResult } from "./run";
import { postOpening, startBooks } from "./start";

const REFUSALS: Record<string, string> = {
  books_item_passed:
    "Part of the opening list has been paid or received already. Reverse that entry first, or ask for an adjustment entry.",
  book_account_name: "That name is already used by another account or category.",
  book_party_name: "That name is already on the list.",
};

const save = (actorId: string, fn: (tx: Tx) => Promise<BooksResult>) => run(actorId, "unlock", fn, REFUSALS);

/** The refusal when one of the form's rows, locked by now, is no longer what the form was opened with. */
function changedSince(own: Parameters<typeof seenOf>[0], { name, seen }: Pick<NamesInput, "name" | "seen">) {
  const shown = own.filter((r) => name[r.id]);
  if (!shown.length || seenOf(shown) === seen) return null;
  return fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
}

/** The typed list as lines: the accounts by id, then one open item per row. */
async function openingLines(tx: Tx, { institutionId, balance, row }: OpeningInput): Promise<Line[] | null> {
  const typed = Object.entries(balance).filter(([, fils]) => fils);
  const own = await tx
    .select({ id: bookAccount.id, type: bookAccount.type, key: bookAccount.key })
    .from(bookAccount)
    .where(eq(bookAccount.institutionId, institutionId));
  const lines: Line[] = [];
  for (const [id, fils] of typed) {
    const a = own.find((x) => x.id === id);
    if (a?.key === "vat_owed") lines.push({ at: { account: id }, fils: -fils });
    else if (a?.key === "vat_reclaim" || (a && ["cash", "bank", "petty_cash"].includes(a.type)))
      lines.push({ at: { account: id }, fils });
    else return null; // a crafted form
  }
  for (const r of row) {
    const { side } = OPENING_KINDS[r.kind];
    const person = r.kind === "people_owe" || r.kind === "owe_people";
    const partyId = r.who && (await (person ? personNamed : partyNamed)(tx, institutionId, r.who));
    lines.push({
      at: {
        opens: {
          key: r.kind,
          what: r.what ?? OPENING_KINDS[r.kind].label,
          partyId: partyId || undefined,
          dueOn: r.dueOn,
        },
      },
      fils: side * r.amount,
    });
  }
  return lines;
}

/**
 * The go-live date with the opening balances. The first save starts the books; until the first day is closed the list
 * can be saved again, which reverses the old entry and posts the new one. The date stays.
 */
export function saveOpening(actorId: string, input: OpeningInput, today: string): Promise<BooksResult> {
  const { institutionId, goLive } = input;
  return save(actorId, async (tx) => {
    const by = { institutionId, goLive, createdBy: actorId };
    const [started] = await tx
      .select({ goLive: books.goLive })
      .from(books)
      .where(eq(books.institutionId, institutionId))
      .for("update");
    if (started && started.goLive !== goLive)
      return fail("date_fixed", "The day Accounts starts on cannot change once it is saved.");
    // a slip in the year could never be put right
    if (!started && Math.abs(Date.parse(goLive) - Date.parse(today)) > 366 * 86_400_000)
      return fail("date_far", "Accounts must start within a year of today. Check the date.");
    const [closed] = await tx
      .select({ id: dayClose.id })
      .from(dayClose)
      .where(eq(dayClose.institutionId, institutionId))
      .limit(1);
    if (closed)
      return fail("day_closed", "A day is closed already, so the opening balances stay. Use an adjustment entry.");
    const [matched] = await tx
      .select({ id: bankMatch.id })
      .from(bankMatch)
      .where(and(eq(bankMatch.institutionId, institutionId), isNotNull(bankMatch.finishedAt)))
      .limit(1);
    if (matched)
      return fail("matched", "A bank month is matched already, so the opening balances stay. Use an adjustment entry.");

    const lines = await openingLines(tx, input);
    if (!lines) return fail("invalid", "Check the opening balances.");
    if (!started)
      return (await startBooks(tx, { institutionId, goLive, startedBy: actorId }, lines, today))
        ? done
        : fail("busy", "Someone else started the books at the same moment. Reload the page.");
    const before = await currentOpening(tx, institutionId);
    if (before !== input.replaces)
      return fail(
        "stale",
        "Someone else saved the opening balances since you opened them. Reload the page to see their changes.",
      );
    if (before)
      await postEntry(
        tx,
        {
          institutionId,
          kind: "reversal",
          entryDate: goLive,
          what: "Opening balances",
          note: "The opening list was saved again",
          reversesId: before,
          createdBy: actorId,
        },
        opposite(await linesOf(tx, before)),
      );
    await postOpening(tx, by, lines);
    return done;
  });
}

/** The bank accounts and petty-cash boxes: renamed, switched off once empty, added. Cash in hand is Raiz's own. */
export function saveMoneyAccounts(actorId: string, input: MoneyAccountsInput): Promise<BooksResult> {
  const { institutionId, name, active, holder, newBank, newBox, newBoxHolder } = input;
  return save(actorId, async (tx) => {
    // as a close does: it waits for the entries being written, and the next ones see which accounts are still in use
    await tx.select({ id: books.id }).from(books).where(eq(books.institutionId, institutionId)).for("update");
    const own = await tx
      .select()
      .from(bookAccount)
      .where(and(eq(bookAccount.institutionId, institutionId), inArray(bookAccount.type, ["bank", "petty_cash"])))
      .for("update");
    const stale = changedSince(own, input);
    if (stale) return stale;
    const next = own
      .filter((a) => name[a.id])
      .map((a) => ({ a, name: name[a.id], isActive: a.id in active, holder: a.holder && (holder[a.id] ?? a.holder) }))
      .filter((n) => n.name !== n.a.name || n.isActive !== n.a.isActive || n.holder !== n.a.holder);
    for (const { a, isActive } of next) {
      if (isActive || !a.isActive) continue;
      const [{ fils }] = await tx
        .select({ fils: sum(bookLine.amountFils) })
        .from(bookLine)
        .where(eq(bookLine.accountId, a.id));
      if (Number(fils)) return fail("has_money", `${a.name} still holds money. Move it with a transfer first.`);
    }
    for (const { a, ...set } of next) await tx.update(bookAccount).set(set).where(eq(bookAccount.id, a.id));
    if (newBank) await tx.insert(bookAccount).values({ institutionId, type: "bank", name: newBank });
    if (newBox) await tx.insert(bookAccount).values({ institutionId, type: "petty_cash", name: newBox, holder: newBoxHolder }); // prettier-ignore
    return done;
  });
}

/** Names without a login: the directors (Setup), or a supplier or customer on their own book (A7). */
const saveParties = (kind: "director" | "outside") => (actorId: string, input: NamesInput) =>
  save(actorId, async (tx) => {
    const { institutionId, name, active, newName } = input;
    const own = await tx
      .select()
      .from(bookParty)
      .where(and(eq(bookParty.institutionId, institutionId), eq(bookParty.kind, kind)))
      .for("update");
    const stale = changedSince(own, input);
    if (stale) return stale;
    for (const p of own) {
      const set = { name: name[p.id], isActive: p.id in active };
      if (set.name && (set.name !== p.name || set.isActive !== p.isActive))
        await tx.update(bookParty).set(set).where(eq(bookParty.id, p.id));
    }
    if (newName) await tx.insert(bookParty).values({ institutionId, kind, name: newName });
    return done;
  });
export const saveDirectors = saveParties("director");
export const saveSupplier = saveParties("outside");

/** Expense categories, the accountant's and the admins'. One Raiz itself posts to takes a new name but stays on. */
export function saveCategories(actorId: string, input: NamesInput) {
  return save(actorId, async (tx) => {
    const { institutionId, name, active, newName } = input;
    const own = await tx
      .select()
      .from(bookAccount)
      .where(and(eq(bookAccount.institutionId, institutionId), eq(bookAccount.type, "expense")))
      .for("update");
    const stale = changedSince(own, input);
    if (stale) return stale;
    for (const a of own) {
      const set = { name: name[a.id], isActive: !!a.key || a.id in active };
      if (set.name && (set.name !== a.name || set.isActive !== a.isActive))
        await tx.update(bookAccount).set(set).where(eq(bookAccount.id, a.id));
    }
    if (newName) await tx.insert(bookAccount).values({ institutionId, type: "expense", name: newName });
    return done;
  });
}
