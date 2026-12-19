import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { monthEnd } from "@/lib/books/dates";
import { owedItems } from "@/lib/db/books/owed";
import { db, type Tx } from "@/lib/db/client";
import { bookAccount, bookParty } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { movePartyTo, partyNamed, partyOfStaff } from "@/lib/workflows/books/party";
import { payOutAdvance, paySalaries, postOverpaid, postSalaryMonth } from "@/lib/workflows/books/people";
import { ago, balance, cleanBooks, close, entries, SUPER, testBooks, TODAY, type TestBooks } from "./books";
import { cleanStaff, insertStaff, personOf, testStaff } from "./staff";

// M17 task 15, what HR will call: salary counts in the month worked (the owner, 13 Dec 2026). The wireframe's
// September, on last month.
const MONTH = ago(Number(TODAY.slice(8))).slice(0, 7);
const on = (day: number) => `${MONTH}-${String(day).padStart(2, "0")}`;
const LAST = monthEnd(MONTH);
let a: TestBooks;
let bank: string;
let ahmed: string;
let advance: string;
let toPay: string;

const post = <T>(fn: (tx: Tx) => Promise<T>) => withActor(SUPER, "test", fn);
const by = () => ({ institutionId: a.id, createdBy: SUPER });
const said = (e: unknown) => String((e as { cause?: Error }).cause?.message);

beforeAll(async () => {
  a = await testBooks("HRP", on(1));
  bank = await post(async (tx) => {
    const [b] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    ahmed = await partyNamed(tx, a.id, "Ahmed Example");
    return b.id;
  });
});
afterAll(async () => {
  await cleanStaff([a.id]);
  await cleanBooks([a.id]);
});

describe("what HR posts (remaining-portals §2.6)", () => {
  it("an advance paid out is owed by the person, and is no expense", async () => {
    const paid = { ...by(), partyId: ahmed, fils: 1_000_00, from: a.account.cash, date: on(10) };
    advance = (await post((tx) => payOutAdvance(tx, paid)))!;
    expect(await entries(a.id)).toEqual([
      { kind: "advance", day: on(10), late: false, lines: { people_owe: 1000, cash: -1000 } },
    ]);
    expect(await owedItems(db(), a.id, "owed_to")).toMatchObject([
      { item: advance, who: "Ahmed Example", what: "Salary advance", fils: 1_000_00 },
    ]);
  });

  it("a month finalized after it is over is an expense of its last day, the rest still to pay", async () => {
    await close(a, LAST); // no cash moves, so a closed day takes it
    const month = { ...by(), month: MONTH, what: "September's salaries", gross: 58_000_00 };
    toPay = (await post((tx) =>
      postSalaryMonth(tx, { ...month, recovered: [{ item: advance, fils: 500_00 }] }, TODAY),
    ))!;
    expect((await entries(a.id)).at(-1)).toEqual({
      kind: "salary",
      day: LAST,
      late: false,
      lines: { salary: 58000, people_owe: -500, salaries_to_pay: -57500 },
    });
    expect(await owedItems(db(), a.id, "owed_by")).toMatchObject([{ item: toPay, who: null, fils: -57_500_00 }]);
  });

  it("finalized during the month, it counts that day", async () => {
    const now = { ...by(), month: TODAY.slice(0, 7), what: "One last salary", gross: 100_00, recovered: [] };
    await post((tx) => postSalaryMonth(tx, now, TODAY));
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "salary", day: TODAY, lines: { salary: 100 } });
  });

  it("paid, what was owed goes down with each account, with no expense", async () => {
    const from = [
      { account: bank, fils: 50_000_00 },
      { account: a.account.cash, fils: 7_500_00 },
    ];
    const pay = { ...by(), item: toPay, what: "September's salaries", date: TODAY };
    await post((tx) => paySalaries(tx, { ...pay, from }));
    expect((await entries(a.id)).at(-1)).toMatchObject({
      kind: "salary_paid",
      lines: { salaries_to_pay: 57500, "Example Bank": -50000, cash: -7500 },
    });
    expect(await balance(a, "salaries_to_pay")).toBe(-100);
    expect(await post((tx) => paySalaries(tx, { ...pay, from: [{ account: bank, fils: 1 }] })).catch(said)).toBe(
      "books_item_passed",
    );
  });

  it("takes back no more of an advance than is owed, and nothing before the books started", async () => {
    const month = { ...by(), month: TODAY.slice(0, 7), what: "Too much", gross: 1_000_00 };
    const recovered = [{ item: advance, fils: 501_00 }];
    expect(await post((tx) => postSalaryMonth(tx, { ...month, recovered }, TODAY)).catch(said)).toBe(
      "books_item_passed",
    );
    const before = ago(Number(TODAY.slice(8)) + 40).slice(0, 7);
    expect(await post((tx) => postSalaryMonth(tx, { ...month, month: before, recovered: [] }, TODAY))).toBeNull();
  });

  it("a salary that only pays back an advance is an expense, with nothing left to pay", async () => {
    const last = { ...by(), month: TODAY.slice(0, 7), what: "One last salary", gross: 500_00 };
    const recovered = [{ item: advance, fils: 500_00 }];
    expect(await post((tx) => postSalaryMonth(tx, { ...last, recovered }, TODAY))).toBeNull();
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "salary", lines: { salary: 500, people_owe: -500 } });
    expect(await owedItems(db(), a.id, "owed_to")).toEqual([]);
  });

  it("what was paid beyond somebody's last day is owed by them, once the books started (DR-62)", async () => {
    const over = { ...by(), partyId: ahmed, fils: 1166_67 };
    const before = (await entries(a.id)).length;
    await post((tx) => postOverpaid(tx, { ...over, date: ago(Number(TODAY.slice(8)) + 40) }));
    expect((await entries(a.id)).length).toBe(before);
    await post((tx) => postOverpaid(tx, { ...over, date: TODAY }));
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "salary", lines: { salary: -1166.67, people_owe: 1166.67 } }); // prettier-ignore
    expect(await owedItems(db(), a.id, "owed_to")).toMatchObject([{ who: "Ahmed Example", fils: 1166_67 }]);
  });
});

it("a name joined to a record brings its book along; beside a book the record has, it is switched off (DR-58)", async () => {
  const name = (fullName: string) =>
    post(async (tx) => personOf(await insertStaff(tx, { institutionId: a.id, fullName }), tx));
  const [one, two] = [await name("Ms One"), await name("Ms Two")];
  const record = await personOf(await testStaff(a.id));
  const [first, second] = await post(async (tx) => [
    await partyOfStaff(tx, a.id, one),
    await partyOfStaff(tx, a.id, two),
  ]);
  await post((tx) => movePartyTo(tx, one, record));
  await post((tx) => movePartyTo(tx, two, record));
  const of = async (id: string) => {
    const [p] = await db().select().from(bookParty).where(eq(bookParty.id, id));
    return [p.staffId, p.isActive];
  };
  expect([await of(first), await of(second)]).toEqual([
    [record, true],
    [record, false],
  ]);
  expect(await post((tx) => partyOfStaff(tx, a.id, record))).toBe(first);
});
