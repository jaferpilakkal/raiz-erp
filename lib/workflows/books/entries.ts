// The Add forms (A2): one save for all of them. The lines come from `formLines`, the same the screen showed; a form that
// touches the other institution writes its other half there in the same transaction. Its action has authorized the actor.
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { countsOn } from "@/lib/books/dates";
import {
  entryDay,
  FORMS,
  formLines,
  needsNote,
  openOf,
  payeeOf,
  personOf,
  whatOf,
  type Choices,
} from "@/lib/books/forms";
import { expense, payOff, type Line } from "@/lib/books/rules";
import { adjustmentPlaces, formChoices, openItems } from "@/lib/db/books/add";
import type { Tx } from "@/lib/db/client";
import { bookEntry, bookEntryCheck, monthClose, vatSettledMonth } from "@/lib/db/schema";
import { formatMonth } from "@/lib/format";
import type { AdjustmentInput, EntryInput, LookInput } from "@/lib/validators/books";
import { dropParts, joinStaged, removeDocuments, storeDocuments } from "@/lib/workflows/uploads";
import { partyNamed, partyOfOther, partyOfStaff } from "./party";
import { openBooks, postEntry, type EntryHead } from "./post";
import { done, fail, Refused, refused, run, type BooksResult } from "./run";

/**
 * Whom the entry is with: the other institution, a person or a party chosen, an outsider's name typed. A name typed is
 * never somebody on the staff list (DR-64). Null for nobody.
 */
async function partyFor(tx: Tx, input: EntryInput, c: Choices): Promise<string | null> {
  const { institutionId, kind, who, party } = input;
  if (kind === "paid_for_other") return c.other && partyOfOther(tx, institutionId, c.other.id);
  const person = personOf(kind, input, c);
  if (person) return person.kind === "staff" ? partyOfStaff(tx, institutionId, person.value) : person.value;
  const bill = kind === "from_supplier" && openOf(kind, input, c)[0]?.partyId;
  if (bill) return bill;
  if (who) return partyNamed(tx, institutionId, who);
  return (party && c.open.find((o) => payeeOf(o) === party)?.partyId) || null;
}

const figures = ({ bill, deductionReason, extraReason }: EntryInput) =>
  bill && {
    beforeVatFils: bill.beforeVat,
    vatFils: bill.vat,
    deductionFils: bill.deduction,
    deductionReason,
    extraFils: bill.extra,
    extraReason,
  };

/**
 * The same event in the other institution's books (§2.7, case 4): the expense and what they now owe this school, or the
 * money of a transfer waiting in their To check. A day they have closed takes it today, marked late; a month they have
 * closed refuses it. Their dashboard asks for a look at it (DR-80).
 */
async function otherHalf(
  tx: Tx,
  input: EntryInput,
  other: NonNullable<Choices["other"]>,
  head: EntryHead,
  today: string,
) {
  const { id: institutionId } = other;
  const there = await openBooks(tx, institutionId);
  if (!there || input.date < there.goLive)
    throw new Refused("other_not_started", `Accounts had not started at ${other.name} on that date.`);
  const month = input.date.slice(0, 7);
  const [closed] = await tx
    .select({ id: monthClose.id })
    .from(monthClose)
    .where(and(eq(monthClose.institutionId, institutionId), eq(monthClose.month, `${month}-01`)));
  if (closed)
    throw new Refused("other_month_closed", `${formatMonth(month)} is closed in ${other.name}'s books. Choose a later date.`); // prettier-ignore
  const { date: entryDate, late } = countsOn(input.date, today, there.closedTo);
  const partyId = await partyOfOther(tx, institutionId, input.institutionId);
  const theirs = {
    institutionId,
    entryDate,
    late,
    partyId,
    note: input.note,
    pairId: head.pairId,
    byOther: true,
    createdBy: head.createdBy,
  };
  if (input.kind === "paid_for_other") {
    const { what, purchasedFrom } = head;
    await postEntry(
      tx,
      { ...theirs, kind: "paid_by_other", invoiceDate: input.invoiceDate, what, purchasedFrom, ...figures(input) },
      expense(input.bill!, { account: input.category! }, { opens: { key: "owe_other", what, partyId } }),
    );
    return;
  }
  const owed = (await openItems(tx, institutionId)).filter((o) => o.key === "other_owes" && o.partyId === partyId);
  const what = "Transfer from the other institution";
  const lines = payOff(owed, input.fils!, { opens: { key: "to_check", what, partyId, note: input.note } });
  if (!lines)
    throw new Refused("other_differs", `${other.name}'s books say less is owed. Look at both before you pay.`);
  await postEntry(tx, { ...theirs, kind: "transfer_in", what }, lines);
}

/** Saves one Add form. The photo is stored first and taken away again if the entry is refused. */
export async function addEntry(actorId: string, input: EntryInput, today: string): Promise<BooksResult> {
  const { institutionId, kind, date, invoiceDate } = input;
  if (date > today || (invoiceDate && invoiceDate > today)) return fail("after_today", "The date is after today.");
  const pdf = input.photo.length ? await joinStaged(input.photo) : null;
  if (input.photo.length && !pdf) return fail("photo_gone", "Attachment: choose the file again.");
  const photo = pdf ? [{ path: `books/${institutionId}/${randomUUID()}.pdf`, pdf, tokens: input.photo }] : [];
  if (!(await storeDocuments(photo))) return fail("photo_not_stored", "We could not keep the attachment. Try again.");
  let saved = false;
  try {
    const r = await run(actorId, "books", async (tx) => {
      const books = await openBooks(tx, institutionId);
      if (!books) return refused("books_not_started");
      const c = await formChoices(tx, institutionId);
      if (needsNote(kind, input, c) && !input.note) return fail("no_note", "Say in the note what it is for.");
      const partyId = await partyFor(tx, input, c);
      const lines = formLines(kind, input, c, partyId ?? undefined);
      const asksWho = FORMS[kind].fields.some((f) => ["who", "person", "party", "other"].includes(f.ask));
      const nobodys = openOf(kind, input, c).some((o) => o.alone);
      if (!lines || (asksWho && !partyId && !nobodys)) {
        const paysOff =
          FORMS[kind].pays ||
          (kind === "transfer" && input.to === c.other?.id) ||
          (kind === "from_supplier" && openOf(kind, input, c).length > 0);
        throw paysOff && input.money
          ? new Refused("more_than_open", "That is more than is open now. Look at the amount again.")
          : new Refused("not_offered", "One of the choices is no longer there. Choose again.");
      }
      const other = kind === "paid_for_other" || (kind === "transfer" && input.to === c.other?.id) ? c.other : null;
      const id = randomUUID();
      const head: EntryHead = {
        id,
        institutionId,
        kind,
        entryDate: entryDay(input, c.vat.open, books.goLive),
        invoiceDate,
        what: whatOf(kind, input, c),
        partyId: partyId ?? openOf(kind, input, c)[0]?.partyId,
        purchasedFrom: input.purchasedFrom,
        note: input.note,
        ...figures(input),
        billPath: photo[0]?.path,
        pairId: other ? id : undefined,
        createdBy: actorId,
      };
      await postEntry(tx, head, lines);
      if (input.months.length)
        await tx
          .insert(vatSettledMonth)
          .values(input.months.map((m) => ({ institutionId, month: `${m}-01`, entryId: id })));
      if (other) await otherHalf(tx, input, other, head, today);
      return done;
    });
    saved = r.ok;
    return r;
  } finally {
    await (saved ? dropParts(photo) : removeDocuments(photo.map((p) => p.path)));
  }
}

/** An adjustment entry (§2.10), the super admin's: the sides are equal (its validator) and only what is offered moves. */
export async function addAdjustment(actorId: string, input: AdjustmentInput, today: string): Promise<BooksResult> {
  const { institutionId, date, note, row } = input;
  if (date > today) return fail("after_today", "The date is after today.");
  return run(actorId, "books", async (tx) => {
    if (!(await openBooks(tx, institutionId))) return refused("books_not_started");
    const { accounts, items } = await adjustmentPlaces(tx, institutionId);
    const lines = row.flatMap(({ place, fils }): Line[] => {
      if (accounts.some((a) => a.value === place)) return [{ at: { account: place }, fils }];
      return items.some((i) => i.value === place) ? [{ at: { item: place }, fils }] : [];
    });
    if (lines.length < row.length) return fail("not_offered", "One of the choices is no longer there. Choose again.");
    const head = { institutionId, entryDate: date, what: note.slice(0, 160), note, createdBy: actorId };
    await postEntry(tx, { ...head, kind: "adjustment" }, lines);
    return done;
  });
}

/** Look, on the dashboard: somebody here has seen what the other institution entered in these books (DR-80). */
export async function lookedAt(actorId: string, { institutionId, entryId }: LookInput): Promise<BooksResult> {
  return run(actorId, "books", async (tx) => {
    const [entry] = await tx
      .select({ id: bookEntry.id })
      .from(bookEntry)
      .where(and(eq(bookEntry.id, entryId), eq(bookEntry.institutionId, institutionId), bookEntry.byOther));
    if (!entry) return fail("not_found", "This entry is no longer there.");
    await tx.insert(bookEntryCheck).values({ institutionId, entryId, checkedBy: actorId }).onConflictDoNothing();
    return done;
  });
}
