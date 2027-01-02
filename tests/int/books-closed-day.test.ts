import "./setup";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { monthEnd, nextDay } from "@/lib/books/dates";
import { entry, type Line } from "@/lib/books/rules";
import type { FormKind } from "@/lib/books/forms";
import { formChoices } from "@/lib/db/books/add";
import { dayPage, firstBusyDay } from "@/lib/db/books/day";
import { pendingOf } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { bookAccount, bookEntry, bookParty } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";
import { payOutAdvance, postOverpaid, postSalaryMonth } from "@/lib/workflows/books/people";
import { partyNamed } from "@/lib/workflows/books/party";
import { postEntry } from "@/lib/workflows/books/post";
import { ago, balance, cleanBooks, close, closeMonthOf, entries, paid, pupil, SUPER, testBooks, TODAY, type TestBooks } from "./books"; // prettier-ignore
import { authUserFor } from "./users";

// A closed day locks everything that moves money, the bank too (ADR-066): every path to the books, on a day closed.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addAdjustmentAction, addEntryAction, chooseAccountAction, reverseEntryAction, settlePayoutAction } =
  await import("@/lib/actions/books");

const DAY = ago(1);
const VAT_MONTH = ago(45).slice(0, 7); // closed, so its VAT can be settled
const CLOSED = { code: "day_closed", message: `${formatDate(DAY)} is closed` };
let a: TestBooks;
let b: TestBooks;
let bank: string;
let director: string;
let category: string;

const send = async (action: typeof addEntryAction, fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await action(a.id, undefined, f);
  return r.ok ? "ok" : { code: r.error.code, message: r.error.message };
};

beforeAll(async () => {
  [a, b] = [await testBooks("CLD", ago(70)), await testBooks("CLE", ago(70))];
  session.user = authUserFor(SUPER, "super_admin");
  category = (await formChoices(db(), a.id)).categories[0].value;
  await withActor(SUPER, "test", async (tx) => {
    [{ id: bank }] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    [{ id: director }] = await tx
      .insert(bookParty)
      .values({ institutionId: a.id, kind: "director", name: "Khalid Example" })
      .returning({ id: bookParty.id });
    const [{ id: partyId }] = await tx
      .insert(bookParty)
      .values({ institutionId: a.id, kind: "outside", name: "Example Trading" })
      .returning({ id: bookParty.id });
    const head = { institutionId: a.id, what: "Opening balances", createdBy: SUPER } as const;
    const open = (key: "customers" | "people_owe" | "deposits_paid" | "bills" | "owe_people" | "deposits_held", fils: number): Line => // prettier-ignore
      ({ at: { opens: { key, what: key, partyId: key === "people_owe" ? director : partyId } }, fils }); // prettier-ignore
    await postEntry(tx, { ...head, kind: "opening", entryDate: ago(70) }, [
      { at: { account: bank }, fils: 1000_00 },
      { at: { key: "cash" }, fils: 1000_00 },
      ...(["customers", "people_owe", "deposits_paid"] as const).map((k) => open(k, 100_00)),
      ...(["bills", "owe_people", "deposits_held"] as const).map((k) => open(k, -100_00)),
      { at: { key: "opening" }, fils: -2000_00 },
    ]);
    await postEntry(
      tx,
      { ...head, kind: "adjustment", entryDate: ago(45), what: "VAT", note: "VAT of a month" },
      entry([{ account: bank }, 5_00], [{ key: "vat_owed" }, -5_00]),
    );
  });
  await closeMonthOf(a, VAT_MONTH);
  const child = await pupil(a.id);
  await paid(child, 500, DAY, "pos");
  await paid(child, 300, DAY, "other");
  await close(a, DAY);
}, 60_000);
afterAll(() => cleanBooks([a.id, b.id]));

describe("a closed day", () => {
  const money: [FormKind, (c: Awaited<ReturnType<typeof formChoices>>) => Record<string, string>][] = [
    ["other_income", () => ({ category: a.account.others, beforeVat: "10", note: "Scrap sold" })],
    ["receive_owed", () => ({ amount: "10" })],
    ["expense", () => ({ category, what: "Tape", beforeVat: "10" })],
    ["pay_bill", () => ({ amount: "10" })],
    ["repay_person", () => ({ amount: "10" })],
    ["from_supplier", () => ({ who: "Example Trading", category, beforeVat: "10" })],
    ["transfer", () => ({ to: a.account.cash, amount: "10" })],
    ["to_person", () => ({ person: director, what: "Company card", amount: "10" })],
    ["from_person", () => ({ amount: "10" })],
    ["deposit_paid", () => ({ who: "Example Landlord", what: "Hall", amount: "10" })],
    ["deposit_back", () => ({ amount: "10" })],
    ["deposit_taken", () => ({ who: "Example Canteen", what: "Keys", amount: "10" })],
    ["deposit_return", () => ({ amount: "10" })],
    ["paid_for_other", (c) => ({ category: c.other!.categories[0].value, what: "Mop", beforeVat: "10" })],
    ["vat_paid", () => ({ amount: "5", [`month.${VAT_MONTH}`]: "on" })],
    ["vat_refunded", () => ({ amount: "5", [`month.${VAT_MONTH}`]: "on" })],
  ];
  const PAYS: Partial<Record<FormKind, string>> = { receive_owed: "customers", pay_bill: "bills", repay_person: "owe_people", from_person: "people_owe", deposit_back: "deposits_paid", deposit_return: "deposits_held" }; // prettier-ignore

  it.each(money)("refuses %s, through the bank", async (form, fields) => {
    const c = await formChoices(db(), a.id);
    const item = c.open.find((o) => o.key === PAYS[form]);
    const party = item && { party: item.partyId!, [`item.${item.item}`]: "on" };
    const typed = { form, money: bank, ...party, ...fields(c) };
    const before = (await entries(a.id)).length;
    expect(await send(addEntryAction, { ...typed, date: DAY })).toEqual(CLOSED);
    expect(await entries(a.id)).toHaveLength(before);
  });

  it("refuses an expense somebody paid with their own money, a payout settled, and an adjustment", async () => {
    const own = { form: "expense", date: DAY, category, what: "Tape", beforeVat: "10", money: director };
    expect(await send(addEntryAction, own)).toEqual(CLOSED);
    const { waiting } = await pendingOf(db(), a.id);
    const payout = { kind: "card_waiting", into: bank, arrived: "490", [`item.${waiting[0].item}`]: "on" };
    expect(await send(settlePayoutAction, { ...payout, date: DAY })).toEqual(CLOSED);
    const rows = { "row.0.place": category, "row.0.to": "10", "row.1.place": a.account.others, "row.1.from": "10" };
    expect(await send(addAdjustmentAction, { ...rows, date: DAY, note: "Wrong category" })).toEqual(CLOSED);
    expect(await send(addAdjustmentAction, { ...rows, date: TODAY, note: "Wrong category" })).toBe("ok");
  });

  it("takes what moves no money: a bill to pay later, income to collect later", async () => {
    const owed = { who: "Example Trading", category, invoiceDate: DAY, beforeVat: "10" };
    expect(await send(addEntryAction, { ...owed, form: "bill", what: "Toner" })).toBe("ok");
    expect(await send(addEntryAction, { ...owed, form: "income_later", category: a.account.fees })).toBe("ok");
    expect((await entries(a.id)).filter((e) => e.kind === "bill" || e.kind === "income_later").map((e) => e.day)).toEqual([DAY, DAY]); // prettier-ignore
  });

  it("gives the account chosen for one of its payments to today, and keeps its own figures", async () => {
    const { toCheck } = await pendingOf(db(), a.id);
    expect(await send(chooseAccountAction, { item: toCheck[0].item, account: bank })).toBe("ok");
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "account_choice", day: TODAY, late: true });
    expect(await balance(a, "to_check")).toBe(0);
  });

  it("of the other institution does not stop a reversal here: their half counts tomorrow, marked late", async () => {
    const their = (await formChoices(db(), a.id)).other!.categories[0].value;
    const fields = { form: "paid_for_other", date: TODAY, category: their, what: "Mop", beforeVat: "10", money: bank };
    expect(await send(addEntryAction, fields)).toBe("ok");
    await close(b, TODAY);
    const [mine] = await db()
      .select({ id: bookEntry.id })
      .from(bookEntry)
      .where(and(eq(bookEntry.institutionId, a.id), eq(bookEntry.kind, "paid_for_other")));
    expect(await send(reverseEntryAction, { entryId: mine.id, reason: "Typed twice" })).toBe("ok");
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "reversal", day: TODAY, late: false });
    expect((await entries(b.id)).at(-1)).toMatchObject({ kind: "reversal", day: nextDay(TODAY), late: true });
  });

  it("is closed by somebody when only the bank moved on it", async () => {
    const fields = { form: "expense", date: TODAY, category, what: "Water", beforeVat: "10", money: bank };
    expect(await send(addEntryAction, fields)).toBe("ok");
    expect(await firstBusyDay(db(), a.id, TODAY, TODAY)).toBe(TODAY);
    const c = await testBooks("CLF", ago(70));
    await withActor(SUPER, "test", (tx) =>
      postEntry(
        tx,
        { institutionId: c.id, kind: "bill", entryDate: ago(3), what: "A bill only", createdBy: SUPER },
        [{ at: { key: "card_fees" }, fils: 10_00 }, { at: { opens: { key: "bills", what: "A bill only" } }, fils: -10_00 }], // prettier-ignore
      ),
    );
    expect(await firstBusyDay(db(), c.id, ago(70), TODAY)).toBeNull();
    expect((await dayPage(c.id, ago(70), TODAY)).day).toBe(TODAY);
    await cleanBooks([c.id]);
  });
});

// HR's two entries that move no money still change a sheet, so neither lands on a closed day.
describe("salaries on a closed day", () => {
  const LAST = monthEnd(ago(Number(TODAY.slice(8))).slice(0, 7));
  let c: TestBooks;
  let partyId: string;
  const by = () => ({ institutionId: c.id, createdBy: SUPER });
  const salaryEntries = () =>
    db()
      .select({ day: bookEntry.entryDate, late: bookEntry.late, invoiced: bookEntry.invoiceDate })
      .from(bookEntry)
      .where(and(eq(bookEntry.institutionId, c.id), eq(bookEntry.kind, "salary")))
      .orderBy(bookEntry.createdAt);
  beforeAll(async () => {
    c = await testBooks("CLS", ago(70));
    partyId = await withActor(SUPER, "test", (tx) => partyNamed(tx, c.id, "Ahmed Example"));
  });
  afterAll(() => cleanBooks([c.id]));

  it("puts a last salary that advances took whole on an open day, and keeps its month for the reports", async () => {
    await close(c, LAST);
    await withActor(SUPER, "test", async (tx) => {
      const paid = { ...by(), partyId, fils: 500_00, from: { key: "cash" as const }, date: TODAY };
      const advance = (await payOutAdvance(tx, paid))!;
      const recovered = [{ item: advance, fils: 500_00 }];
      await postSalaryMonth(tx, { ...by(), month: LAST.slice(0, 7), what: "Ahmed", gross: 500_00, recovered }, TODAY);
    });
    expect(await salaryEntries()).toEqual([{ day: TODAY, late: true, invoiced: LAST }]);
  });

  it("puts money paid too much on tomorrow when today is closed", async () => {
    await close(c, TODAY);
    await withActor(SUPER, "test", (tx) => postOverpaid(tx, { ...by(), partyId, fils: 100_00, date: TODAY }));
    expect((await salaryEntries()).at(-1)).toEqual({ day: nextDay(TODAY), late: true, invoiced: TODAY });
  });
});
