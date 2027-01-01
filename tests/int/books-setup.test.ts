import "./setup";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { owedItems } from "@/lib/db/books/owed";
import { booksSetup } from "@/lib/db/books/setup";
import { db, type Tx } from "@/lib/db/client";
import { draftOf, salaryMonths, seenIn } from "@/lib/db/hr/salaries";
import { bookAccount, bookParty, changeLog, dayClose, unlockEvent } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { leavingInput, paidInput } from "@/lib/validators/hr";
import { openBooks, postEntry } from "@/lib/workflows/books/post";
import { finalizeLast, finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { removeStaff } from "@/lib/workflows/hr/leaving";
import { ago, cleanBooks, entries, opened, SUPER, testBooks, type TestBooks } from "./books";
import { advance } from "./october";
import { cleanStaff, personOf, testStaff } from "./staff";
import { rolesFor } from "./users";

// M17 task 4, Setup (A10): the real actions with only the session stubbed.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const actions = await import("@/lib/actions/books");
const { unlockAction } = await import("@/lib/actions/unlock");

const as = (role: Role, ...institutionIds: string[]) =>
  (session.user = { id: SUPER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, fullName: "Test", email: null }); // prettier-ignore
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);
const account = async (b: TestBooks, name: string) =>
  (
    await db()
      .select()
      .from(bookAccount)
      .where(and(eq(bookAccount.institutionId, b.id), eq(bookAccount.name, name)))
  )[0];

const DAY = today();
const made: TestBooks[] = [];
const school = async (name: string) => {
  const b = await testBooks(name, null);
  made.push(b);
  return b;
};
/** The wireframe's opening list: 164,400.00 on each side. */
const opening = (b: TestBooks, bank: string, over: Record<string, string> = {}) =>
  form({
    goLive: DAY,
    [`balance.${b.account.cash}`]: "2,000.00",
    [`balance.${bank}`]: "150,000.00",
    [`balance.${b.account.vat_reclaim}`]: "400.00",
    [`balance.${b.account.vat_owed}`]: "1,900.00",
    "row.0.kind": "deposits_paid",
    "row.0.who": "Ejari, DEWA",
    "row.0.amount": "12,000.00",
    "row.1.kind": "bills",
    "row.1.who": "Example Bus Company",
    "row.1.what": "August transport",
    "row.1.amount": "3,150.00",
    "row.1.dueOn": DAY,
    ...over,
  });
/** What the books hold now, by account, in AED. */
const balances = async (b: TestBooks) =>
  Object.fromEntries(
    (
      await db().execute<{ name: string; aed: string }>(sql`
        select coalesce(a.key, a.name) as name, sum(l.amount_fils) / 100.0 as aed
        from book_line l join book_account a on a.id = l.account_id
        where l.institution_id = ${b.id} group by 1 having sum(l.amount_fils) <> 0`)
    ).map((r) => [r.name, Number(r.aed)]),
  );
const LIST = {
  cash: 2000,
  "Example Bank": 150000,
  deposits_paid: 12000,
  vat_reclaim: 400,
  bills: -3150,
  vat_owed: -1900,
  opening: -159350,
};

let a: TestBooks;
let b: TestBooks;
let bank: string;
let earlier: string[];
beforeAll(async () => {
  earlier = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
  [a, b] = [await school("SETA"), await school("SETB")];
  as("super_admin");
  expect(code(await actions.saveMoneyAccountsAction(a.id, form({ newBank: "Example Bank" })))).toBe("ok");
  bank = (await account(a, "Example Bank")).id;
});
beforeEach(() => void as("super_admin"));
afterAll(async () => {
  await cleanStaff(made.map((m) => m.id));
  await cleanBooks(made.map((m) => m.id));
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    if (earlier.length) await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlier));
    else await tx.delete(unlockEvent);
  });
});

describe("who may", () => {
  it("the go-live, the money accounts and the directors are the super admin's", async () => {
    for (const role of ["accountant", "institution_admin"] as const) {
      as(role, a.id);
      expect(code(await actions.saveOpeningAction(a.id, opening(a, bank)))).toBe("out_of_scope");
      expect(code(await actions.saveMoneyAccountsAction(a.id, form({ newBank: "Second" })))).toBe("out_of_scope");
      expect(code(await actions.saveDirectorsAction(a.id, form({ newName: "Khalid Example" })))).toBe("out_of_scope");
      expect(code(await unlockAction("books", "opening", a.id))).toBe("not_found");
    }
  });
  it("the categories are the accountant's and the admins', in their own institution", async () => {
    as("accountant", a.id);
    expect(code(await unlockAction("books", "categories", a.id))).toBe("ok");
    expect(code(await actions.saveCategoriesAction(a.id, form({ newName: "Example category" })))).toBe("ok");
    expect(code(await actions.saveCategoriesAction(b.id, form({ newName: "Example category" })))).toBe("out_of_scope");
    expect(code(await unlockAction("books", "categories", b.id))).toBe("not_found");
    as("admission_officer", a.id);
    expect(code(await actions.saveCategoriesAction(a.id, form({ newName: "Another" })))).toBe("out_of_scope");
  });
  it("a screen shows only the institutions whose books the user keeps", async () => {
    const at = async (role: Role, chosen?: string) =>
      (await booksScope({ ...(as(role, a.id) as never as Parameters<typeof booksScope>[0]) }, chosen))?.one.id;
    expect(await at("accountant", b.id)).toBe(a.id); // a crafted id shows their own
    expect(await at("admission_officer")).toBeUndefined();
    expect(await at("super_admin", b.id)).toBe(b.id);
  });
});

describe("a person or supplier an entry names", () => {
  it("is never deleted and keeps its kind and institution; its name may be put right (DR-36)", async () => {
    const own = await school("SETP");
    const [{ id }] = await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(bookParty).values({ institutionId: own.id, kind: "outside", name: "Exampel Printers" }).returning({ id: bookParty.id }), // prettier-ignore
    );
    const write = (fn: (tx: Tx) => Promise<unknown>) =>
      withActor(SUPER, "test", fn).then(
        () => "saved",
        (e: { cause?: Error }) => e.cause?.message,
      );
    const set = (v: Partial<typeof bookParty.$inferInsert>) =>
      write((tx) => tx.update(bookParty).set(v).where(eq(bookParty.id, id)));
    expect(await set({ kind: "director" })).toBe("books_party_fixed");
    expect(await set({ institutionId: a.id })).toBe("books_party_fixed");
    expect(await write((tx) => tx.delete(bookParty).where(eq(bookParty.id, id)))).toBe("books_party_fixed");
    expect(await set({ name: "Example Printers" })).toBe("saved");
    expect(await set({ isActive: false })).toBe("saved");
    const [renamed] = await db()
      .select({ old: changeLog.old })
      .from(changeLog)
      .where(and(eq(changeLog.rowId, id), sql`'name' = any(${changeLog.changedColumns})`));
    expect(renamed.old).toMatchObject({ name: "Exampel Printers" });
  });
});

describe("the opening balances", () => {
  it("save as the drawing has them: 164,400.00 on each side, the rest worked out", async () => {
    expect(await actions.saveOpeningAction(a.id, opening(a, bank))).toEqual({ ok: true });
    expect(await balances(a)).toEqual(LIST);
    const s = await booksSetup(a.id);
    expect([s.goLive, s.closed]).toEqual([DAY, false]);
    expect(s.opening.filter((l) => l.fils > 0).reduce((t, l) => t + l.fils, 0)).toBe(164_400_00);
    expect(s.opening.find((l) => l.key === "bills")).toMatchObject({ who: "Example Bus Company", what: "August transport", dueOn: DAY }); // prettier-ignore
    expect(s.opening.find((l) => l.key === "deposits_paid")).toMatchObject({ what: "Deposit paid" });
  });
  it("saved again, the old entry is reversed and the new one stands", async () => {
    const again = async (over: Record<string, string> = {}) =>
      code(
        await actions.saveOpeningAction(
          a.id,
          opening(a, bank, { replaces: (await booksSetup(a.id)).openingId!, ...over }),
        ),
      );
    const first = (await booksSetup(a.id)).openingId!;
    expect(await again({ [`balance.${bank}`]: "100,000" })).toBe("ok");
    // a list opened before that save, or before the books started, changes nothing
    expect(await again({ replaces: first })).toBe("stale");
    expect(await again({ replaces: "" })).toBe("stale");
    expect(await balances(a)).toEqual({ ...LIST, "Example Bank": 100000, opening: -109350 });
    expect((await booksSetup(a.id)).opening).toHaveLength(7);
    expect(await again()).toBe("ok");
    expect(await balances(a)).toEqual(LIST);
    // the supplier is on the list once, whatever the case it was typed in
    expect(await again({ "row.1.who": "example bus COMPANY" })).toBe("ok");
    const names = await db().select({ name: bookParty.name }).from(bookParty).where(eq(bookParty.institutionId, a.id));
    expect(names.map((n) => n.name).sort()).toEqual(["Ejari, DEWA", "Example Bus Company"]);
  });
  it("keeps its date, and refuses a date far from today and another institution's account", async () => {
    expect(code(await actions.saveOpeningAction(a.id, opening(a, bank, { goLive: ago(40) })))).toBe("date_fixed");
    expect(code(await actions.saveOpeningAction(b.id, form({ goLive: "2001-09-01" })))).toBe("date_far");
    const theirs = form({ goLive: DAY, [`balance.${bank}`]: "5" });
    expect(code(await actions.saveOpeningAction(b.id, theirs))).toBe("invalid");
    expect((await booksSetup(b.id)).goLive).toBeNull();
  });
  it("the financial year starts on 1 April until Setup says another month; it alone can change (A11)", async () => {
    const y = await school("SETY");
    const save = async (over: Record<string, string>) =>
      code(await actions.saveOpeningAction(y.id, form({ goLive: DAY, replaces: (await booksSetup(y.id)).openingId ?? "", ...over }))); // prettier-ignore
    const year = async () => (await booksSetup(y.id)).yearMonth;
    expect(await year()).toBe(4);
    expect(await save({ yearMonth: "13" })).toBe("invalid");
    expect(await save({ yearMonth: "9" })).toBe("ok");
    expect(await year()).toBe(9);
    expect(await save({ yearMonth: "1" })).toBe("ok");
    expect(await year()).toBe(1);
    const user = as("super_admin") as never as Parameters<typeof booksScope>[0];
    expect((await booksScope(user, y.id))!.one).toMatchObject({ goLive: DAY, yearMonth: 1 });
    expect((await booksScope(user, b.id))!.one).toMatchObject({ goLive: null, yearMonth: 4 });
  });
  it("people are picked, so two of one name never mix (DR-64)", async () => {
    const d = await school("SETD");
    const [one, two] = [
      await personOf(await testStaff(d.id, { fullName: "Huda Example" })),
      await personOf(await testStaff(d.id, { fullName: "Huda Example" })),
    ];
    const rows = {
      "row.0.kind": "people_owe",
      "row.0.person": one,
      "row.0.amount": "500",
      "row.1.kind": "owe_people",
      "row.1.person": two,
      "row.1.amount": "200",
      "row.2.kind": "bills",
      "row.2.who": "Huda Example",
      "row.2.amount": "30",
    };
    const save = async (over: Record<string, string> = {}) =>
      code(await actions.saveOpeningAction(d.id, form({ goLive: DAY, ...rows, ...over })));
    expect(await save({ "row.0.person": "" })).toBe("invalid"); // a typed name is nobody
    expect(await save({ "row.0.person": await personOf(await testStaff(a.id)) })).toBe("invalid"); // another school's
    expect(await save()).toBe("ok");
    const named = async () =>
      new Map((await booksSetup(d.id)).opening.flatMap((l) => (l.who ? [[l.key, l.person] as const] : [])));
    const first = await named();
    const outsider = first.get("bills")!; // a name of the books' own, on nobody's record
    expect(first).toEqual(new Map([["people_owe", one], ["owe_people", two], ["bills", outsider]])); // prettier-ignore
    // a debt whose name was typed before people were picked keeps it when the list is saved again (Codex on #298)
    const again = async () =>
      save({ replaces: (await booksSetup(d.id)).openingId!, "row.1.person": outsider, "row.0.amount": "510" });
    expect([await again(), await again()]).toEqual(["ok", "ok"]);
    expect((await named()).get("owe_people")).toBe(outsider);
  });
  it("stays once a day is closed", async () => {
    const c = await school("SETC");
    expect(code(await actions.saveOpeningAction(c.id, form({ goLive: DAY })))).toBe("ok"); // no balance at all
    expect(await balances(c)).toEqual({});
    await withActor(SUPER, "test", (tx) => tx.insert(dayClose).values({ institutionId: c.id, day: DAY, closedBy: SUPER })); // prettier-ignore
    expect(code(await actions.saveOpeningAction(c.id, form({ goLive: DAY })))).toBe("day_closed");
    expect((await booksSetup(c.id)).closed).toBe(true);
  });
});

describe("books started late take in what HR did since their first day (DR-14)", () => {
  const GO_LIVE = "2027-09-15";
  const at = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-09-10T08:00:00Z") }));
  afterAll(() => void vi.useRealTimers());

  /** The same three months at a school whose super admin starts Accounts on its first day, or only at the end. */
  const months = async (name: string, late: boolean) => {
    at("2027-09-10");
    const c = await school(name);
    expect(code(await actions.saveMoneyAccountsAction(c.id, form({ newBank: "Example Bank" })))).toBe("ok");
    const { id: from } = await account(c, "Example Bank");
    const dana = await testStaff(c.id, { fullName: "Dana Example", ministryNo: "12345678900031" }, [3000, 1000]);
    const hadi = await testStaff(c.id, { fullName: "Hadi Example" }, [2000, 500]); // no ministry number: paid by hand
    const lend = async (id: string, amount: string, n: number, date: string) =>
      expect(code(await payAdvance(SUPER, await advance(c.id, id, amount, n, "2027-09"), { date, from }))).toBe("ok");
    const start = async (day: string) => {
      at(day);
      const balances = { [`balance.${c.account.cash}`]: "5,000", [`balance.${from}`]: "100,000" };
      expect(code(await actions.saveOpeningAction(c.id, form({ goLive: GO_LIVE, ...balances })))).toBe("ok");
    };
    const salaries = async (month: string, finalized: string, paidOn: string) => {
      at(finalized);
      const seen = seenIn(await draftOf(c.id, month));
      expect(code(await finalizeMonth(SUPER, { institutionId: c.id, month, seen }))).toBe("ok");
      at(paidOn);
      const run = (await salaryMonths(c.id, paidOn)).runs.find((r) => r.month === month)!;
      const paid = paidInput.parse({ paidOn, bankFrom: from, handFrom: c.account.cash });
      expect(code(await markPaid(SUPER, run.id, paid))).toBe("ok");
    };
    await lend(dana, "600", 2, "2027-09-10"); // before the first day: on the opening list
    if (!late) await start(GO_LIVE);
    at("2027-09-20");
    await lend(hadi, "400", 1, "2027-09-20");
    await salaries("2027-09", "2027-09-30", "2027-10-03");
    await salaries("2027-10", "2027-10-25", "2027-10-28");
    at("2027-11-02"); // told late that Hadi left: ten days of October were paid too much
    expect(code(await removeStaff(SUPER, hadi, leavingInput.parse({ lastDay: "2027-10-20", reason: "resigned" })))).toBe("ok"); // prettier-ignore
    const seen = seenIn(await draftOf(c.id, "2027-11", { only: hadi }));
    expect(code(await finalizeLast(SUPER, hadi, { seen }))).toBe("ok");
    if (late) await start("2027-11-03");
    const owed = (await owedItems(db(), c.id, "owed_to")).map((o) => [o.who, o.what, o.fils, o.openedOn]);
    return { entries: await entries(c.id), owed };
  };

  it("the same books, started before all of it or after it", async () => {
    const early = await months("SETE", false);
    expect(early.entries.map((e) => [e.kind, e.day, e.lines])).toEqual([
      ["opening", GO_LIVE, { cash: 5000, "Example Bank": 100000, people_owe: 600, opening: -105600 }],
      ["advance", "2027-09-20", { people_owe: 400, "Example Bank": -400 }],
      ["salary", "2027-09-30", { salary: 6500, people_owe: -700, salaries_to_pay: -5800 }],
      ["salary_paid", "2027-10-03", { salaries_to_pay: 5800, "Example Bank": -3700, cash: -2100 }],
      ["salary", "2027-10-25", { salary: 6500, people_owe: -300, salaries_to_pay: -6200 }],
      ["salary_paid", "2027-10-28", { salaries_to_pay: 6200, "Example Bank": -3700, cash: -2500 }],
      ["salary", "2027-11-02", { people_owe: 833.33, salary: -833.33 }],
    ]);
    expect(early.owed).toEqual([["Hadi Example", "Salary paid beyond the last day", 833_33, "2027-11-02"]]);
    expect(await months("SETF", true)).toEqual(early);
  }, 60_000);
});

describe("the lists", () => {
  it("a bank account takes a new name, and is switched off only once it is empty", async () => {
    const save = async (f: Record<string, string>) => actions.saveMoneyAccountsAction(a.id, form(await opened(f)));
    expect(code(await save({ [`name.${bank}`]: "Example Bank" }))).toBe("has_money"); // not ticked: switched off
    expect(code(await save({ newBank: "example bank" }))).toBe("book_account_name");
    // cash in hand is not on this list: a crafted name leaves it as it is
    expect(code(await save({ [`name.${a.account.cash}`]: "Mine" }))).toBe("ok");
    expect((await account(a, "Cash in hand")).id).toBe(a.account.cash);
  });
  it("a petty cash box is held by a director or somebody on the staff, who are picked", async () => {
    const save = async (f: Record<string, string>) => actions.saveMoneyAccountsAction(a.id, form(await opened(f)));
    const box = () => account(a, "Petty cash");
    const kavya = await personOf(await testStaff(a.id, { fullName: "Kavya Example" }));
    const away = await personOf(await testStaff(b.id, { fullName: "Hadi Example" }));
    const [director, outsider] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookParty)
        .values([
          { institutionId: a.id, kind: "director", name: "Salma Example" },
          { institutionId: a.id, kind: "outside", name: "Example Shop" },
        ])
        .returning({ id: bookParty.id }),
    );
    for (const nobody of [away, outsider!.id, SUPER.replace(/a/g, "9")])
      expect(code(await save({ newBox: "Petty cash", newBoxHolder: nobody }))).toBe("invalid");
    expect(code(await save({ newBox: "Petty cash", newBoxHolder: kavya }))).toBe("ok");
    const made = await box();
    const [party] = await db().select().from(bookParty).where(eq(bookParty.id, made!.holderId!));
    expect([made!.holder, made!.isActive, party!.staffId]).toEqual(["Kavya Example", true, kavya]);

    const row = { [`name.${made!.id}`]: "Petty cash", [`active.${made!.id}`]: "on" };
    expect(code(await save({ ...row, [`holder.${made!.id}`]: director!.id }))).toBe("ok");
    expect(await box()).toMatchObject({ holder: "Salma Example", holderId: director!.id });
    expect(code(await save({ ...row, [`holder.${made!.id}`]: away }))).toBe("invalid");

    // a box whose holder was typed before they were picked keeps that name until somebody is chosen, also once closed
    await withActor(SUPER, "test", (tx) =>
      tx.update(bookAccount).set({ holder: "Driver", holderId: null }).where(eq(bookAccount.id, made!.id)),
    );
    expect(code(await save({ [`name.${made!.id}`]: "Petty cash", [`holder.${made!.id}`]: "" }))).toBe("ok");
    expect(await box()).toMatchObject({ holder: "Driver", holderId: null, isActive: false });
  });
  it("an account being switched off waits for the entry that is reaching it", async () => {
    expect(code(await actions.saveMoneyAccountsAction(a.id, form({ newBank: "Second Bank" })))).toBe("ok");
    const { id } = await account(a, "Second Bank");
    const { off } = await withActor(SUPER, "test", async (tx) => {
      await openBooks(tx, a.id);
      const off = actions.saveMoneyAccountsAction(a.id, form(await opened({ [`name.${id}`]: "Second Bank" })));
      await new Promise((r) => setTimeout(r, 300)); // it is at the lock by now
      await postEntry(
        tx,
        { institutionId: a.id, kind: "transfer", entryDate: DAY, what: "Transfer", createdBy: SUPER },
        [
          { at: { account: id }, fils: 500 },
          { at: { key: "cash" }, fils: -500 },
        ],
      );
      return { off };
    });
    expect(code(await off)).toBe("has_money");
  });
  it("a category is renamed or switched off; one the books need stays on", async () => {
    const rent = await account(a, "Rent");
    const salary = await account(a, "Salary");
    const save = async (f: Record<string, string>) => actions.saveCategoriesAction(a.id, form(await opened(f)));
    expect(code(await save({ [`name.${rent.id}`]: "School rent", [`name.${salary.id}`]: "Salaries" }))).toBe("ok");
    expect(await account(a, "School rent")).toMatchObject({ id: rent.id, isActive: false });
    expect(await account(a, "Salaries")).toMatchObject({ id: salary.id, isActive: true });
    expect(await account(a, "Donation")).toMatchObject({ isActive: true }); // not on the form: left alone
    expect(code(await save({ [`name.${rent.id}`]: "School rent", [`active.${rent.id}`]: "on" }))).toBe("ok");
    expect(await account(a, "School rent")).toMatchObject({ isActive: true });
    expect(code(await save({ newName: "salaries" }))).toBe("book_account_name");
  });
  it("income categories are a list of their own, and may share a name with an expense one (DR-18)", async () => {
    const save = async (f: Record<string, string>) => actions.saveIncomeCategoriesAction(a.id, form(await opened(f)));
    as("accountant", a.id);
    expect(code(await unlockAction("books", "income_categories", a.id))).toBe("ok");
    expect(code(await actions.saveIncomeCategoriesAction(b.id, form({ newName: "Trips" })))).toBe("out_of_scope");
    expect(code(await save({ newName: "Donation" }))).toBe("ok"); // an expense category too
    expect(code(await save({ newName: "donation" }))).toBe("book_account_name");
    const income = async () => (await booksSetup(a.id)).income;
    expect((await income()).map((c) => [c.key, c.name, c.used])).toEqual([["fees", "Fees", false], ["others", "Others", false], [null, "Donation", false]]); // prettier-ignore
    const [fees, , gifts] = await income();
    // Raiz's own takes a name and stays on; one added here is switched off; an expense category is not on this list
    const rent = await account(a, "School rent");
    const own = { [`name.${fees.id}`]: "School fees", [`name.${gifts.id}`]: "Gifts" };
    const { seen } = await opened(own);
    expect(code(await save({ ...own, seen, [`name.${rent.id}`]: "Mine" }))).toBe("ok");
    expect((await income()).map((c) => [c.name, c.isActive])).toEqual([["School fees", true], ["Others", true], ["Gifts", false]]); // prettier-ignore
    expect(await account(a, "School rent")).toMatchObject({ id: rent.id, isActive: true });
  });
  it("a director is a name on the list", async () => {
    const save = async (f: Record<string, string>) => actions.saveDirectorsAction(a.id, form(await opened(f)));
    expect(code(await save({ newName: "Khalid Example" }))).toBe("ok");
    const [d] = (await booksSetup(a.id)).directors;
    expect(d).toMatchObject({ name: "Khalid Example", isActive: true });
    expect(code(await save({ [`name.${d.id}`]: "Khalid Example" }))).toBe("ok");
    expect((await booksSetup(a.id)).directors[0]).toMatchObject({ isActive: false });
    expect(code(await save({ newName: "Khalid example" }))).toBe("book_party_name");
  });
  it("two people open a list: the second save is refused, and the first one's change stays", async () => {
    const [rent, gifts] = [await account(a, "School rent"), await account(a, "Donation")];
    const list = {
      [`name.${rent.id}`]: "School rent",
      [`active.${rent.id}`]: "on",
      [`name.${gifts.id}`]: "Donation",
      [`active.${gifts.id}`]: "on",
    };
    const [first, second] = [await opened(list), await opened(list)];
    const save = (f: Record<string, string>) => actions.saveCategoriesAction(a.id, form(f));
    expect(code(await save({ ...first, [`name.${rent.id}`]: "Rent" }))).toBe("ok");
    expect(code(await save({ ...second, [`name.${gifts.id}`]: "Gifts" }))).toBe("stale");
    expect(await account(a, "Rent")).toMatchObject({ id: rent.id });
    expect(await account(a, "Donation")).toMatchObject({ id: gifts.id });
    const [d] = (await booksSetup(a.id)).directors;
    expect(code(await actions.saveDirectorsAction(a.id, form({ [`name.${d.id}`]: "Other" })))).toBe("stale");
    expect(code(await actions.saveMoneyAccountsAction(a.id, form({ [`name.${bank}`]: "Other" })))).toBe("stale");
  });
});
