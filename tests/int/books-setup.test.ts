import "./setup";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { booksScope } from "@/lib/db/books/scope";
import { booksSetup } from "@/lib/db/books/setup";
import { db } from "@/lib/db/client";
import { bookAccount, bookParty, dayClose, unlockEvent } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { openBooks, postEntry } from "@/lib/workflows/books/post";
import { cleanBooks, opened, SUPER, testBooks, type TestBooks } from "./books";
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
    expect(code(await actions.saveOpeningAction(a.id, opening(a, bank, { goLive: "2027-01-01" })))).toBe("date_fixed");
    expect(code(await actions.saveOpeningAction(b.id, form({ goLive: "2001-09-01" })))).toBe("date_far");
    const theirs = form({ goLive: DAY, [`balance.${bank}`]: "5" });
    expect(code(await actions.saveOpeningAction(b.id, theirs))).toBe("invalid");
    expect((await booksSetup(b.id)).goLive).toBeNull();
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

describe("the lists", () => {
  it("a bank account takes a new name, and is switched off only once it is empty", async () => {
    const save = async (f: Record<string, string>) => actions.saveMoneyAccountsAction(a.id, form(await opened(f)));
    expect(code(await save({ [`name.${bank}`]: "Example Bank" }))).toBe("has_money"); // not ticked: switched off
    expect(code(await save({ newBank: "example bank" }))).toBe("book_account_name");
    expect(code(await save({ newBox: "Petty cash", newBoxHolder: "Kavya Example" }))).toBe("ok");
    const box = await account(a, "Petty cash");
    expect(box).toMatchObject({ type: "petty_cash", holder: "Kavya Example", isActive: true });
    expect(code(await save({ [`name.${box.id}`]: "Petty cash", [`holder.${box.id}`]: "Omar Example" }))).toBe("ok");
    expect(await account(a, "Petty cash")).toMatchObject({ holder: "Omar Example", isActive: false });
    // cash in hand is not on this list: a crafted name leaves it as it is
    expect(code(await save({ [`name.${a.account.cash}`]: "Mine" }))).toBe("ok");
    expect((await account(a, "Cash in hand")).id).toBe(a.account.cash);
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
