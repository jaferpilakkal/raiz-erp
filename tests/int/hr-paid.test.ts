import "./setup";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import { bell } from "@/lib/db/bell";
import { accountsDashboard } from "@/lib/db/books/dashboard";
import { db } from "@/lib/db/client";
import { draftOf, lastSalaryOf, salariesToPay, seenIn, withoutEmail } from "@/lib/db/hr/salaries";
import { needsOf } from "@/lib/db/hr/needs";
import { staffRecord } from "@/lib/db/hr/staff";
import { bookAccount, staffMember } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { finalizeInput, leavingInput } from "@/lib/validators/hr";
import { finalizeLast, finalizeMonth } from "@/lib/workflows/hr/finalize";
import { removeStaff } from "@/lib/workflows/hr/leaving";
import { balance, cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, personOf, testStaff } from "./staff";
import { rolesFor } from "./users";

// HR finalizes, the accountant pays (the owner, 1 Jan 2027; ADR-066): who may press Paid, and what each of them is told.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const { markPaidAction } = await import("@/lib/actions/hr");

const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
const login = (role: Role, ...institutionIds: string[]) => ({ id: OFFICER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, employmentId: null }); // prettier-ignore
const as = (role: Role, ...institutionIds: string[]) => void (session.user = login(role, ...institutionIds));
// what happened is kept 60 days by the database's own clock, which is not the one set here: ask for all of it
const texts = async (role: Role, id: string) => (await bell(login(role, id), new Date(0))).map((i) => i.text);
const waits = async (role: Role, id: string) => (await texts(role, id)).filter((t) => t.includes("to pay"));
let a: TestBooks;
let b: TestBooks;
let bank: string;
const who = {} as Record<"Ibrahim" | "Rana" | "Lina", string>;
const runs = async () => salariesToPay(db(), a.id, "2027-10-29");
const pay = async (id: string) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ paidOn: "2027-10-29", bankFrom: bank, handFrom: a.account.cash })) f.set(k, v);
  return code(await markPaidAction(id, undefined, f));
};

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-16T08:00:00Z") });
  [a, b] = [await testBooks("HPA", "2027-10-01"), await testBooks("HPB", null)];
  [{ id: bank }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  for (const [name, ministryNo] of [["Ibrahim", "12345678900001"], ["Rana", "12345678900002"], ["Lina", null]] as const) // prettier-ignore
    who[name] = await testStaff(a.id, { fullName: `${name} Example`, ministryNo, email: name === "Rana" ? "rana@example.test" : null }, [2200, 1300]); // prettier-ignore
  expect(code(await removeStaff(SUPER, who.Ibrahim, leavingInput.parse({ lastDay: "2027-10-15", reason: "resigned" })))).toBe("ok"); // prettier-ignore
  const seen = seenIn(await draftOf(a.id, "2027-10", { only: who.Ibrahim }));
  expect(code(await finalizeLast(SUPER, who.Ibrahim, { seen }))).toBe("ok");
  on("2027-10-29");
  const month = finalizeInput.parse({ institutionId: a.id, month: "2027-10", seen: seenIn(await draftOf(a.id, "2027-10")) }); // prettier-ignore
  expect(code(await finalizeMonth(SUPER, month))).toBe("ok");
});
afterAll(async () => {
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
  vi.useRealTimers();
});

it("what HR finalized waits for the accountant, the oldest first, the bank file apart from what goes by hand", async () => {
  expect(await runs()).toMatchObject([
    { kind: "last", month: "2027-10", who: "Ibrahim Example", lastDay: "2027-10-15", people: 1, bank: 1750_00, hand: 0, finalizedOn: "2027-10-16", inBooks: true }, // prettier-ignore
    { kind: "month", month: "2027-10", who: null, lastDay: null, people: 2, bank: 3500_00, hand: 3500_00, finalizedOn: "2027-10-29", inBooks: true }, // prettier-ignore
  ]);
  expect(await salariesToPay(db(), b.id, "2027-10-29")).toEqual([]);
  // Lina has no email: HR prints her slip
  expect(await withoutEmail([who.Rana, who.Lina])).toEqual(new Set([who.Lina]));
});

it("is the accountant's in Needs action and the bell, and no longer HR's", async () => {
  const { actions } = await accountsDashboard(db(), [{ id: a.id, name: "Example", goLive: "2027-10-01", yearMonth: 4 } as never], "2027-10-29"); // prettier-ignore
  const [last, month] = await runs();
  expect(actions.filter((x) => x.text.includes("to pay"))).toMatchObject([
    { tag: "Today", text: "Last salary to pay: Ibrahim Example, 1,750.00", link: "Pay", href: `/accounts/owed?institution=${a.id}&salary=${last.id}` }, // prettier-ignore
    { tag: "3 days", text: "Salaries to pay: Oct 2027, 7,000.00", href: `/accounts/owed?institution=${a.id}&salary=${month.id}` }, // prettier-ignore
  ]);
  expect(await waits("accountant", a.id)).toEqual(["Salaries to pay: Oct 2027, 7,000.00", "Last salary to pay: Ibrahim Example, 1,750.00"]); // prettier-ignore
  expect(await waits("accountant", b.id)).toEqual([]);
  expect((await needsOf(a.id, "2027-10-29")).filter((n) => /salar/.test(n.text))).toEqual([]);
});

it("only whoever keeps the accounts of that institution marks it Paid, once; then HR is told", async () => {
  const [last, month] = await runs();
  const before = await balance(a, "salaries_to_pay");
  as("hr", a.id);
  expect(await pay(month.id)).toBe("not_found");
  as("accountant", b.id);
  expect(await pay(month.id)).toBe("not_found");
  expect(await balance(a, "salaries_to_pay")).toBe(before);
  as("accountant", a.id);
  expect(await pay(month.id)).toBe("ok");
  expect(await pay(month.id)).toBe("salary_paid_pkey");
  expect(await pay(last.id)).toBe("ok");
  expect(await balance(a, "salaries_to_pay")).toBe(0);
  expect(await runs()).toEqual([]);
  expect(await waits("accountant", a.id)).toEqual([]);
  expect(await texts("hr", a.id)).toEqual(expect.arrayContaining(["The last salary of Ibrahim Example is paid", "The salaries of Oct 2027 are paid"])); // prettier-ignore
  const { member } = (await staffRecord(who.Ibrahim))!;
  expect((await lastSalaryOf(member, "2027-10-29"))!.run).toMatchObject({ paidOn: "2027-10-29" });
});
