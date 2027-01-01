import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dayPage } from "@/lib/db/books/day";
import { balances, sheet } from "@/lib/db/books/sheet";
import { db } from "@/lib/db/client";
import { bookAccount, bookSetAside, changeLog, dayClose } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { Role } from "@/lib/authz";
import { postEntry } from "@/lib/workflows/books/post";
import { ago, cleanBooks, SUPER, testBooks, TODAY, type TestBooks } from "./books";
import { rolesFor } from "./users";

// Reserved cash and money on hold (design §5.5), through the real action with only the session stubbed.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { setAsideAction } = await import("@/lib/actions/books");
const as = (role: Role, ...institutionIds: string[]) =>
  (session.user = { id: SUPER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, fullName: "Test", email: null }); // prettier-ignore

const [CLOSED, GO_LIVE] = [ago(2), ago(3)];
let a: TestBooks;
let b: TestBooks;
let bank: string;
const day = (key: string) => ({ by: "day" as const, key, label: "", title: "", from: key, to: key, ends: key });
const sheetOf = (on: string) => sheet(db(), { id: a.id, name: "", goLive: GO_LIVE, yearMonth: 4 }, day(on));
const parts = async (col: "cash" | "bank", on = TODAY) =>
  (await balances(db(), a.id, on))[col].map((p) => [p.label, p.fils / 100]);
const set = async (over: Record<string, string>, at = a) => {
  const f = new FormData();
  const fields = { account: a.account.cash!, amount: "2,000.00", fromDay: TODAY, note: "School trip", ...over };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await setAsideAction(at.id, undefined, f);
  return r.ok ? "ok" : `${r.error.code}: ${r.error.message}`;
};

beforeAll(async () => {
  [a, b] = [await testBooks("ASD", GO_LIVE), await testBooks("ASO", GO_LIVE)];
  await withActor(SUPER, "test", async (tx) => {
    const [made] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    bank = made!.id;
    await postEntry(
      tx,
      { institutionId: a.id, kind: "opening", entryDate: GO_LIVE, what: "Opening", createdBy: SUPER },
      [
        { at: { key: "cash" }, fils: 5_000_00 },
        { at: { account: bank }, fils: 90_000_00 },
        { at: { key: "opening" }, fils: -95_000_00 },
      ],
    );
    for (const d of [GO_LIVE, CLOSED]) await tx.insert(dayClose).values({ institutionId: a.id, day: d, closedBy: SUPER }); // prettier-ignore
  });
});
beforeEach(() => void as("accountant", a.id));
afterAll(() => cleanBooks([a.id, b.id]));

describe("money set aside", () => {
  it("splits the balance, moves no total, and Day close still counts all of the cash", async () => {
    const before = [await sheetOf(TODAY), (await dayPage(a.id, GO_LIVE, TODAY)).boxes];
    expect(await set({})).toBe("ok");
    expect(await parts("cash")).toEqual([["Cash in hand", 3_000], ["Reserved cash", 2_000]]); // prettier-ignore
    expect(await set({ account: bank, amount: "15,000", note: "Held by the bank" })).toBe("ok");
    expect(await parts("bank")).toEqual([["Available", 75_000], ["On hold", 15_000]]); // prettier-ignore
    expect([await sheetOf(TODAY), (await dayPage(a.id, GO_LIVE, TODAY)).boxes]).toEqual(before);
    const [row] = await db().select().from(bookSetAside).where(eq(bookSetAside.accountId, bank));
    expect(row).toMatchObject({ amountFils: 15_000_00, fromDay: TODAY, note: "Held by the bank", createdBy: SUPER });
    expect((await db().select().from(changeLog).where(eq(changeLog.rowId, row!.id))).length).toBe(1);
  });
  it("the newest of a day counts from that day on, and 0 releases it", async () => {
    expect(await set({ fromDay: ago(1), amount: "500" })).toBe("ok");
    expect(await parts("cash", ago(1))).toEqual([["Cash in hand", 4_500], ["Reserved cash", 500]]); // prettier-ignore
    expect((await parts("cash"))[1]).toEqual(["Reserved cash", 2_000]); // today has its own
    expect(await set({ amount: "0", note: "Trip paid" })).toBe("ok");
    expect(await parts("cash")).toEqual([["Cash in hand", 5_000], ["Reserved cash", 0]]); // prettier-ignore
    expect((await parts("cash", ago(1)))[1]).toEqual(["Reserved cash", 500]);
  });
  it("refuses more than the account holds, a closed day, a day to come, and no note", async () => {
    const rows = () => db().$count(bookSetAside, eq(bookSetAside.institutionId, a.id));
    const before = await rows();
    expect(await set({ amount: "5,000.01" })).toBe("too_much: The balance is 5,000.00");
    expect(await set({ fromDay: CLOSED })).toMatch(/^day_closed: .* is closed$/);
    expect(await set({ fromDay: ago(-1) })).toMatch(/^future: /);
    expect(await set({ fromDay: ago(4) })).toMatch(/^books_before_go_live: /);
    expect(await set({ note: " " })).toMatch(/^invalid: /);
    expect(await set({ amount: "-1" })).toMatch(/^invalid: /);
    expect(await rows()).toBe(before);
  });
  it("is for the cash in hand or a bank account of these books, by who keeps them", async () => {
    expect(await set({ account: a.account.nomod_waiting! })).toMatch(/^invalid: /);
    as("super_admin");
    expect(await set({ account: b.account.cash!, amount: "0" })).toMatch(/^invalid: /); // another institution's
    for (const [role, at] of [
      ["accountant", b.id],
      ["hr", a.id],
      ["academic_coordinator", a.id],
    ] as const) {
      as(role, at);
      expect(await set({ amount: "0" })).toMatch(/^out_of_scope: /);
    }
  });
});
