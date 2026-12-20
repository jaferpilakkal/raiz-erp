import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { monthEnd } from "@/lib/books/dates";
import { formChoices } from "@/lib/db/books/add";
import { matchOf } from "@/lib/db/books/month";
import { owedItems } from "@/lib/db/books/owed";
import { booksSetup } from "@/lib/db/books/setup";
import { db, type Tx } from "@/lib/db/client";
import { draftOf, salaryMonths, seenIn } from "@/lib/db/hr/salaries";
import { bookAccount, bookParty } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { entryInput, openingInput } from "@/lib/validators/books";
import { finalizeInput, paidInput, payAdvanceInput } from "@/lib/validators/hr";
import { addEntry } from "@/lib/workflows/books/entries";
import { movePartyTo, partyNamed, partyOfStaff } from "@/lib/workflows/books/party";
import { payOutAdvance, paySalaries, postOverpaid, postSalaryMonth } from "@/lib/workflows/books/people";
import { saveOpening } from "@/lib/workflows/books/setup";
import { finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { ago, balance, cleanBooks, close, entries, SUPER, testBooks, TODAY, type TestBooks } from "./books";
import { code } from "./forms";
import { advance as lent } from "./october";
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
    const paid = { ...by(), partyId: ahmed, fils: 1_000_00, from: { account: a.account.cash }, date: on(10) };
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
      { at: { account: bank }, fils: 50_000_00 },
      { at: { account: a.account.cash }, fils: 7_500_00 },
    ];
    const pay = { ...by(), what: "September's salaries", date: TODAY };
    const owed = (fils: number) => [{ at: { item: toPay }, fils }];
    await post((tx) => paySalaries(tx, { ...pay, owed: owed(57_500_00), from }));
    expect((await entries(a.id)).at(-1)).toMatchObject({
      kind: "salary_paid",
      lines: { salaries_to_pay: 57500, "Example Bank": -50000, cash: -7500 },
    });
    expect(await balance(a, "salaries_to_pay")).toBe(-100);
    const more = { owed: owed(1), from: [{ at: { account: bank }, fils: 1 }] };
    expect(await post((tx) => paySalaries(tx, { ...pay, ...more })).catch(said)).toBe("books_item_passed");
  });

  it("takes back no more of an advance than is owed; a month before the start counts on the first day (DR-75)", async () => {
    const month = { ...by(), month: TODAY.slice(0, 7), what: "Too much", gross: 1_000_00 };
    const recovered = [{ item: advance, fils: 501_00 }];
    expect(await post((tx) => postSalaryMonth(tx, { ...month, recovered }, TODAY)).catch(said)).toBe(
      "books_item_passed",
    );
    const before = ago(Number(TODAY.slice(8)) + 40).slice(0, 7);
    const early = { ...month, month: before, recovered: [] };
    expect(await post((tx) => postSalaryMonth(tx, early, ago(Number(TODAY.slice(8)) + 40)))).toBeNull(); // finalized before it too
    expect(await post((tx) => postSalaryMonth(tx, early, TODAY))).not.toBeNull();
    expect((await entries(a.id))[0]).toEqual({ kind: "salary", day: on(1), late: false, lines: { salary: 1000, salaries_to_pay: -1000 } }); // prettier-ignore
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

describe("HR's money from before the books started", () => {
  const at = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
  const made: string[] = [];
  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-12-01T08:00:00Z") }));
  afterAll(async () => {
    vi.useRealTimers();
    await cleanStaff(made);
    await cleanBooks(made);
  });
  /** A school with Dana, 4,000 a month by the bank's file, and the way its people do things. */
  const school = async (name: string) => {
    const b = await testBooks(name, null);
    made.push(b.id);
    const [{ id: theirs }] = await post((tx) =>
      tx.insert(bookAccount).values({ institutionId: b.id, type: "bank", name: "Example Bank" }).returning(),
    );
    const dana = await testStaff(b.id, { fullName: "Dana Example", ministryNo: "12345678900021" }, [3000, 1000]);
    const seen = async (month: string) => seenIn(await draftOf(b.id, month));
    return {
      id: b.id,
      dana,
      bank: theirs,
      cash: b.account.cash!,
      held: (key: string) => balance(b, key),
      lend: async (amount: string, months: number, first: string, date: string) =>
        payAdvance(SUPER, await lent(b.id, dana, amount, months, first), payAdvanceInput.parse({ date })).then(code),
      finalize: async (month: string) =>
        finalizeMonth(SUPER, finalizeInput.parse({ institutionId: b.id, month, seen: await seen(month) })).then(code),
      paid: async (paidOn: string) => {
        const [run] = (await salaryMonths(b.id, paidOn)).runs;
        expect(run!.inBooks).toBe(true); // so the dialog asks for the account
        return markPaid(SUPER, run!.id, paidInput.parse({ paidOn, bankFrom: theirs })).then(code);
      },
      open: async (goLive: string, today: string, over: object = {}) => {
        const replaces = (await booksSetup(b.id)).openingId ?? "";
        const balance = { [theirs]: "10,000" };
        return saveOpening(SUPER, openingInput.parse({ institutionId: b.id, goLive, balance, replaces, ...over }), today).then(code); // prettier-ignore
      },
      add: (form: string, date: string, over: object) =>
        addEntry(SUPER, entryInput.parse({ institutionId: b.id, form, date, ...over }), date).then(code),
    };
  };

  it("December, finalized before the start and paid on 5 January, comes off the opening Salaries to pay (DR-13)", async () => {
    const s = await school("HRD");
    at("2027-12-28");
    expect(await s.finalize("2027-12")).toBe("ok");
    at("2028-01-05");
    const row = [
      { kind: "salaries_to_pay", what: "Salaries to pay, December", amount: "4,000" },
      { kind: "salaries_to_pay", what: "Salaries to pay, August", amount: "900" },
    ];
    expect(await s.open("2028-01-01", "2028-01-05", { row: { ...row } })).toBe("ok");
    // August, which HR never had, is paid with Pay a bill; December waits for HR's Paid
    const offered = (await formChoices(db(), s.id)).open.filter((o) => o.key === "salaries_to_pay");
    expect(offered.map((o) => [o.what, o.alone ?? false]).sort()).toEqual([["Salaries to pay, August", true], ["Salaries to pay, December", false]]); // prettier-ignore
    const pay = (what: string, amount: string) => {
      const { item } = offered.find((o) => o.what.endsWith(what))!;
      return s.add("pay_bill", "2028-01-05", { party: item, item: { [item]: "on" }, amount, money: s.bank });
    };
    expect(await pay("December", "4,000")).not.toBe("ok");
    expect(await pay("August", "900")).toBe("ok");
    expect(await s.paid("2028-01-05")).toBe("ok");
    expect((await entries(s.id)).filter((e) => e.kind === "salary_paid")).toEqual([
      { kind: "salary_paid", day: "2028-01-05", late: false, lines: { salaries_to_pay: 4000, "Example Bank": -4000 } },
    ]);
    expect(await s.held("salaries_to_pay")).toBe(0);
    const bankHolds = (await matchOf(db(), s.id, s.bank, "2028-01")).lines.reduce((t, l) => t + l.fils, 10_000_00);
    expect(bankHolds).toBe(5_100_00); // as on the statement: 10,000 less 900 less 4,000
  });

  it("what the opening list lacks of it comes off Opening balances, so it can be marked Paid for ever", async () => {
    const s = await school("HRL");
    at("2027-12-28");
    expect(await s.finalize("2027-12")).toBe("ok");
    at("2028-01-05");
    const row = { 0: { kind: "salaries_to_pay", what: "Salaries to pay", amount: "3,500" } };
    expect(await s.open("2028-01-01", "2028-01-05", { row })).toBe("ok");
    expect(await s.paid("2028-01-05")).toBe("ok");
    expect((await entries(s.id)).at(-1)!.lines).toEqual({ salaries_to_pay: 3500, opening: 500, "Example Bank": -4000 });
  });

  it("an advance is one debt: repaid in cash, the salary takes nothing more (DR-65)", async () => {
    const s = await school("HRC");
    at("2027-12-10");
    expect(await s.lend("600", 2, "2027-12", "2027-12-10")).toBe("ok");
    at("2027-12-16");
    expect(await s.open("2027-12-15", "2027-12-16")).toBe("ok");
    expect((await entries(s.id))[0]!.lines).toEqual({ "Example Bank": 10000, people_owe: 600, opening: -10600 });
    // a month from before the start, finalized after it, counts on the first day (DR-75)
    expect(await s.finalize("2027-11")).toBe("ok");
    expect((await entries(s.id)).at(-1)).toMatchObject({ kind: "salary", day: "2027-12-15", lines: { salary: 4000 } });
    const [debt] = await owedItems(db(), s.id, "owed_to");
    expect(debt).toMatchObject({ who: "Dana Example", what: "Salary advance", fils: 600_00 });
    const back = { party: debt!.partyId, amount: "600", money: s.cash };
    expect(await s.add("from_person", "2027-12-16", back)).toBe("ok");
    at("2027-12-28");
    expect(await s.finalize("2027-12")).toBe("ok");
    expect((await entries(s.id)).at(-1)!.lines).toEqual({ salary: 4000, salaries_to_pay: -4000 });
    expect(await s.held("people_owe")).toBe(0);
  });

  it("saved ahead of the first day, the opening list follows what HR pays out and takes back until then", async () => {
    const s = await school("HRW");
    at("2027-12-10");
    expect(await s.lend("600", 2, "2027-12", "2027-12-10")).toBe("ok");
    const row = { 0: { kind: "deposits_paid", who: "Example Landlord", amount: "1,000" } };
    expect(await s.open("2028-01-01", "2027-12-10", { row })).toBe("ok");
    expect([await s.held("people_owe"), await s.held("opening")]).toEqual([600, -11600]);
    at("2027-12-28");
    expect(await s.finalize("2027-12")).toBe("ok"); // 300 of it
    expect([await s.held("people_owe"), await s.held("opening"), await s.held("deposits_paid")]).toEqual([300, -11300, 1000]); // prettier-ignore
    expect((await booksSetup(s.id)).opening.filter((o) => o.advance)).toMatchObject([{ who: "Dana Example", fils: 300_00 }]); // prettier-ignore
    at("2028-01-28");
    expect(await s.finalize("2028-01")).toBe("ok");
    expect((await entries(s.id)).at(-1)!.lines).toEqual({ salary: 4000, people_owe: -300, salaries_to_pay: -3700 });
    expect(await s.held("people_owe")).toBe(0);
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
