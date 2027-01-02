// Setup (A10): the go-live date with the opening balances, the money accounts, the directors and the categories of
// expenses and of income. Each save runs behind the 🔒 switch, in one transaction with the actor set (audit reason "unlock"); its
// action has authorized the actor.
import { and, eq, inArray, isNotNull, sum } from "drizzle-orm";
import { OPENING_KINDS } from "@/lib/books/opening";
import type { Line } from "@/lib/books/rules";
import { pickable } from "@/lib/db/books/people";
import { currentOpening } from "@/lib/db/books/setup";
import type { Tx } from "@/lib/db/client";
import { bankMatch, bookAccount, bookLine, bookParty, books, dayClose } from "@/lib/db/schema";
import type { MoneyAccountsInput, NamesInput, OpeningInput } from "@/lib/validators/books";
import { oneAtATime } from "@/lib/workflows/hr/books";
import { partyNamed, partyOfStaff, partyPicked } from "./party";
import { changedSince, done, fail, Refused, run, type BooksResult } from "./run";
import { repostOpening, startBooks } from "./start";

const REFUSALS: Record<string, string> = {
  books_item_passed:
    "Part of the opening list has been paid or received already. Reverse that entry first, or ask for an adjustment entry.",
  book_account_name: "That name is already used by another account or category of that type.",
  book_party_name: "That name is already on the list.",
};

const save = (actorId: string, fn: (tx: Tx) => Promise<BooksResult>) => run(actorId, "unlock", fn, REFUSALS);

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
    const { side, who } = OPENING_KINDS[r.kind];
    const partyId =
      who === "person"
        ? r.person && (await partyPicked(tx, institutionId, r.person))
        : who && r.who && (await partyNamed(tx, institutionId, r.who));
    if (who && !partyId) return null; // nobody the list offers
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
 * The go-live date with the month the financial year starts in and the opening balances. The first save starts the
 * books; until the first day is closed the list can be saved again, which reverses the old entry and posts the new one.
 * The date stays.
 */
export function saveOpening(actorId: string, input: OpeningInput, today: string): Promise<BooksResult> {
  const { institutionId, goLive, yearMonth } = input;
  return save(actorId, async (tx) => {
    await oneAtATime(tx); // the list takes HR's advances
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
      return fail(
        "matched",
        "A bank month is reconciled already, so the opening balances stay. Use an adjustment entry.",
      );

    const lines = await openingLines(tx, input);
    if (!lines) return fail("invalid", "Check the opening balances.");
    if (!started)
      return (await startBooks(tx, { institutionId, goLive, yearMonth, startedBy: actorId }, lines, today))
        ? done
        : fail("busy", "Someone else started the books at the same moment. Reload the page.");
    const before = await currentOpening(tx, institutionId);
    if (before !== input.replaces)
      return fail(
        "stale",
        "Someone else saved the opening balances since you opened them. Reload the page to see their changes.",
      );
    await tx.update(books).set({ yearMonth }).where(eq(books.institutionId, institutionId));
    await repostOpening(tx, { institutionId, goLive, createdBy: actorId }, before, lines);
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
    const offered = newBoxHolder || Object.values(holder).some(Boolean) ? await pickable(tx, institutionId) : [];
    /** Who was picked, as the box keeps them: the party, and the name they have today. */
    const held = async (person: string) => {
      const p = offered.find((o) => o.value === person);
      if (!p) throw new Refused("invalid", "Choose who holds the petty cash box");
      const holderId = p.kind === "staff" ? await partyOfStaff(tx, institutionId, person) : person;
      return { holder: p.name, holderId };
    };
    const next = [];
    for (const a of own) {
      if (!name[a.id]) continue;
      const person = a.type === "petty_cash" && holder[a.id];
      const n = { a, name: name[a.id], isActive: a.id in active, ...(person && (await held(person))) };
      if (Object.entries(n).some(([k, v]) => k !== "a" && v !== a[k as keyof typeof a])) next.push(n);
    }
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
    if (newBox && newBoxHolder) await tx.insert(bookAccount).values({ institutionId, type: "petty_cash", name: newBox, ...(await held(newBoxHolder)) }); // prettier-ignore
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

/** Categories of one type, the accountant's and the admins'. One Raiz itself posts to takes a new name but stays on. */
const saveAccounts = (type: "expense" | "income") => (actorId: string, input: NamesInput) =>
  save(actorId, async (tx) => {
    const { institutionId, name, active, newName } = input;
    const own = await tx
      .select()
      .from(bookAccount)
      .where(and(eq(bookAccount.institutionId, institutionId), eq(bookAccount.type, type)))
      .for("update");
    const stale = changedSince(own, input);
    if (stale) return stale;
    for (const a of own) {
      const set = { name: name[a.id], isActive: !!a.key || a.id in active };
      if (set.name && (set.name !== a.name || set.isActive !== a.isActive))
        await tx.update(bookAccount).set(set).where(eq(bookAccount.id, a.id));
    }
    if (newName) await tx.insert(bookAccount).values({ institutionId, type, name: newName });
    return done;
  });
export const saveCategories = saveAccounts("expense");
export const saveIncomeCategories = saveAccounts("income");
