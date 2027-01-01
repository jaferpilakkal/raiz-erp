import "./setup";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { nextDay } from "@/lib/books/dates";
import { entry } from "@/lib/books/rules";
import { formChoices } from "@/lib/db/books/add";
import { bell } from "@/lib/db/bell";
import { accountsDashboard } from "@/lib/db/books/dashboard";
import { dayPage, openFlags, waitingCounts } from "@/lib/db/books/day";
import { monthToClose } from "@/lib/db/books/month";
import { onItsWay } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { bookAccount, bookItem, dayClose, dayCloseBox, dayCloseCollector, receiptFlag } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";
import { cancelInput, collectInput } from "@/lib/validators/collection";
import { postEntry } from "@/lib/workflows/books/post";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import { ADMIN, ago, balance, cleanBooks, close, entries, pupil, SUPER, TODAY, testBooks, type TestBooks } from "./books"; // prettier-ignore
import { OFFICER } from "./forms";
import { authUserFor } from "./users";

// M17 task 9, Day close (A4): the wireframe's 13 October through the real actions, on the day before today.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addEntryAction, chooseAccountAction, closeDayAction, flagReceiptAction, settleFlagAction } =
  await import("@/lib/actions/books");

const GO_LIVE = ago(4);
const DAY = ago(1);
let a: TestBooks;
let hana: AuthUser;
let lina: AuthUser;
let keeper: AuthUser;
let admin: AuthUser;
const head = authUserFor(SUPER, "super_admin");
let banks: string[];
let children: string[];
/** The count of DAY, 50 short. */
let counted: Record<string, string>;

type Action = typeof closeDayAction;
const send = async (action: Action, fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await action(a.id, undefined, f);
  return r.ok ? "ok" : r.error.code;
};
const page = (day?: string) => dayPage(a.id, GO_LIVE, TODAY, day);
const take = async (who: AuthUser, child: number, amount: number, mode: string, receivedOn = DAY) => {
  const enrolmentId = children[child];
  const reference = mode === "cash" ? "" : "REF-1";
  const note = mode === "other" ? "Example voucher" : "";
  const input = collectInput.parse({ enrolmentId, amount, mode, reference, note, receivedOn });
  const r = await collectPayment(who, input, TODAY);
  if (!r.ok) throw new Error(r.code);
  return r;
};
/** The form as the page fills it in: every box counted, every line without a flag ticked. */
const filled = async (
  day: string,
  counted: string,
  more: Record<string, string> = {},
): Promise<Record<string, string>> => {
  const p = await page(day);
  return {
    day,
    ...Object.fromEntries(
      p.boxes.flatMap((b) => [
        [`box.${b.id}.shown`, String(b.shouldHold)],
        [`box.${b.id}.counted`, counted],
      ]),
    ),
    ...Object.fromEntries(p.documents.filter((d) => !d.flag).map((d) => [`tick.${d.id}`, "on"])),
    ...more,
  };
};

beforeAll(async () => {
  a = await testBooks("BKD", GO_LIVE);
  hana = authUserFor("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "admission_officer", a.id);
  lina = authUserFor("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", "admission_officer", a.id);
  keeper = authUserFor(SUPER, "accountant", a.id);
  admin = authUserFor("ffffffff-ffff-4fff-8fff-ffffffffffff", "institution_admin", a.id);
  session.user = keeper;
  children = [await pupil(a.id), await pupil(a.id)];
  banks = (
    await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookAccount)
        .values(
          ["Example Bank", "Second Example Bank"].map((name) => ({ institutionId: a.id, type: "bank" as const, name })),
        ) // prettier-ignore
        .returning({ id: bookAccount.id }),
    )
  ).map((b) => b.id);
  await withActor(SUPER, "test", (tx) =>
    postEntry(
      tx,
      { institutionId: a.id, kind: "opening", entryDate: GO_LIVE, what: "Opening balances", createdBy: SUPER },
      entry([{ key: "cash" }, 28_962_00], [{ key: "opening" }, -28_962_00]),
    ),
  );
  await take(hana, 0, 2100, "cash");
  await take(hana, 1, 2100, "cash");
  await take(hana, 0, 2625, "pos");
  await take(lina, 1, 1575, "cash");
  await take(lina, 1, 3150, "account_transfer");
  const { categories } = await formChoices(db(), a.id);
  const add = { date: DAY, money: a.account.cash };
  const typed = [
    { ...add, form: "expense", category: categories[0].value, what: "drinking water", beforeVat: "80", vat: "4" },
    { ...add, form: "transfer", to: banks[0], amount: "20,000" },
  ];
  for (const t of typed) expect(await send(addEntryAction, t as unknown as Record<string, string>)).toBe("ok");
}, 60_000);
afterAll(() => cleanBooks([a.id]));

describe("the database keeps the days' order itself (DR-36)", () => {
  it("a close dated ahead refused by the database, a day before its turn, and one closed already", async () => {
    const b = await testBooks("DAYO", ago(3));
    const put = (day: string) =>
      withActor(SUPER, "test", (tx) => tx.insert(dayClose).values({ institutionId: b.id, day, closedBy: SUPER })).then(
        () => "closed",
        (e: { cause?: Error }) => e.cause?.message,
      );
    expect(await put(ago(2))).toBe("books_day_order");
    expect(await put(ago(3))).toBe("closed");
    expect(await put(ago(3))).toBe("books_day_order");
    expect(await put(ago(1))).toBe("books_day_order");
    await close(b, TODAY);
    expect(await put(ago(-1))).toContain("day_close_come"); // its turn, but tomorrow has not come
    await cleanBooks([b.id]);
  });
});

/** Day close of other books that hold nothing but their empty cash box. */
const emptyDay = (b: TestBooks) => async (day: string, counted: string, reason?: string) => {
  const box = `box.${b.account.cash}`;
  const f = new FormData();
  for (const [k, v] of Object.entries({ day, [`${box}.shown`]: "0", [`${box}.counted`]: counted })) f.set(k, v);
  if (reason) f.set(`${box}.reason`, reason);
  const r = await closeDayAction(b.id, undefined, f);
  return r.ok ? r.message : r.error.code;
};

it("a sent count waits no more once the accountant's next one matches, and is its own institution's", async () => {
  const b = await testBooks("DAYC", DAY);
  session.user = authUserFor(OFFICER, "accountant", b.id);
  const post = emptyDay(b);
  expect(await post(TODAY, "10")).toBe("reason"); // asked before it is sent, as before it is closed
  expect(await post(TODAY, "10", "Not known yet")).toBe("Sent to super admin.");
  expect(await waitingCounts(db(), b.id)).toMatchObject([{ day: TODAY, differences: [{ fils: 10_00 }] }]);
  expect(await waitingCounts(db(), a.id)).toEqual([]);
  expect(await post(TODAY, "0")).toBe(`${formatDate(TODAY)} is closed.`);
  expect(await waitingCounts(db(), b.id)).toEqual([]);
  session.user = keeper;
  await cleanBooks([b.id]);
});

it("a quiet day whose count was sent closes by itself only, never with the next day or the month", async () => {
  const b = await testBooks("DAYQ", DAY);
  session.user = authUserFor(OFFICER, "accountant", b.id);
  const post = emptyDay(b);
  expect(await post(DAY, "10", "Not known yet")).toBe("Sent to super admin.");
  expect(await post(TODAY, "0")).toBe("earlier_open");
  expect((await monthToClose(db(), b.id, DAY, TODAY)).openDay).toBe(DAY);
  expect(await dayPage(b.id, DAY, TODAY)).toMatchObject({ day: DAY, count: { day: DAY } });
  session.user = head;
  expect(await post(DAY, "10", "Left by the bus driver")).toBe(`${formatDate(DAY)} is closed.`);
  expect(await post(TODAY, "10")).toBe("moved"); // the box holds the 10.00 now: the day is next, and was not closed with it
  session.user = keeper;
  await cleanBooks([b.id]);
});

describe("Day close (A4, plan M17 decision 8)", () => {
  it("takes the days in order, beginning with the first that has something to count", async () => {
    const first = await page();
    expect([first.day, first.before, first.closed]).toEqual([GO_LIVE, null, null]);
    expect((await page(DAY)).before).toBe(GO_LIVE);
    expect(await send(closeDayAction, await filled(DAY, "14,653.00"))).toBe("earlier_open");
    expect(await send(closeDayAction, await filled(GO_LIVE, "28,962.00"))).toBe("ok");
    expect(await send(closeDayAction, await filled(GO_LIVE, "28,962.00"))).toBe("closed");
    expect((await page()).day).toBe(DAY); // the two days between have nothing
  });

  it("shows what the box should hold, each collector and each document", async () => {
    const p = await page(DAY);
    expect(p.boxes).toHaveLength(1);
    expect(p.boxes[0].rows.map((r) => [r.label, r.fils])).toEqual([
      ["In the box in the morning", 28_962_00],
      ["Cash received: 3 fee payments", 5775_00],
      ["Cash spent: drinking water", -84_00],
      ["Taken to Example Bank", -20_000_00],
    ]);
    expect(p.boxes[0].shouldHold).toBe(14_653_00);
    expect(p.collectors.map((c) => [c.collectorId, c.mode, c.fils, c.counted])).toEqual([
      [lina.id, "cash", 1575_00, true],
      [lina.id, "account_transfer", 3150_00, false],
      [hana.id, "cash", 4200_00, true],
      [hana.id, "pos", 2625_00, true],
    ]);
    expect(p.documents.map((d) => [d.mode, d.fils, d.places.join(), !!d.unplaced])).toEqual([
      ["cash", 2100_00, "Cash in hand", false],
      ["cash", 2100_00, "Cash in hand", false],
      ["pos", 2625_00, "POS", false],
      ["cash", 1575_00, "Cash in hand", false],
      ["account_transfer", 3150_00, "Unmatched", true],
    ]);
  });

  it("moves a payment out of To check once its account is chosen, once", async () => {
    const item = (await page(DAY)).documents.find((d) => d.unplaced)!.unplaced!;
    expect(await send(chooseAccountAction, { item, account: a.account.fees })).toBe("not_found");
    expect(await send(chooseAccountAction, { item, account: banks[1] })).toBe("ok");
    expect(await send(chooseAccountAction, { item, account: banks[0] })).toBe("chosen");
    expect((await page(DAY)).documents.at(-1)).toMatchObject({ places: ["Second Example Bank"], unplaced: null });
    expect(await balance(a, "to_check")).toBe(0);
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "account_choice", day: DAY, late: false });
  });

  it("waits for the count, the reason and every tick or flag", async () => {
    const good = await filled(DAY, "14,603.00", { [`box.${a.account.cash}.reason`]: "Wrong change given" });
    expect(await send(closeDayAction, { ...good, [`box.${a.account.cash}.counted`]: "" })).toBe("invalid");
    expect(await send(closeDayAction, { ...good, [`box.${a.account.cash}.reason`]: " " })).toBe("reason");
    // a payment saved after the page was drawn moves what the box should hold
    expect(await send(closeDayAction, { ...good, [`box.${a.account.cash}.shown`]: "1455300" })).toBe("moved");
    const short = (await page(DAY)).documents[3];
    const unticked = { ...good };
    delete unticked[`tick.${short.id}`];
    expect(await send(closeDayAction, unticked)).toBe("unticked");

    expect(await send(flagReceiptAction, { entryId: short.id, note: "Cash is 50 short" })).toBe("ok");
    expect(await send(flagReceiptAction, { entryId: short.id, note: "Again" })).toBe("receipt_flag_entry_id_unique");
    const handed = { [`handed.${hana.id}.cash`]: "4,200", [`handed.${hana.id}.pos`]: "", [`handed.${lina.id}.cash`]: "1,525" }; // prettier-ignore
    counted = { ...unticked, ...handed };
  });

  it("sends a count with a difference to the super admin, and closes nothing", async () => {
    const first = { ...counted, [`box.${a.account.cash}.counted`]: "14,600.00" };
    for (const [who, fields] of [
      [keeper, first],
      [admin, counted],
    ] as const) {
      session.user = who;
      const f = new FormData();
      for (const [k, v] of Object.entries(fields)) f.set(k, v);
      expect(await closeDayAction(a.id, undefined, f)).toEqual({ ok: true, message: "Sent to super admin." });
    }
    session.user = keeper;
    expect((await entries(a.id)).filter((e) => e.kind === "cash_difference")).toEqual([]);
    expect(await balance(a, "cash")).toBe(14_653);
    // the newest is the one that waits, as it was typed
    const p = await page(DAY);
    expect(p.closed).toBeNull();
    expect(p.count).toMatchObject({
      day: DAY,
      sentBy: "Demo Institution Admin (Learning Centre)",
      differences: [{ box: "Cash in hand", fils: -50_00 }],
      input: {
        box: { [a.account.cash]: { counted: 14_603_00, reason: "Wrong change given" } },
        handed: { [hana.id]: { cash: 4200_00 }, [lina.id]: { cash: 1525_00 } },
      },
    });
    expect(Object.keys(p.count!.input.tick)).toHaveLength(4);
    expect(await waitingCounts(db(), a.id)).toHaveLength(1);
    // and the days after it wait too
    expect(await send(closeDayAction, await filled(TODAY, "14,603.00"))).toBe("earlier_open");
  });

  it("tells the super admin, and nobody else, in the bell; and whoever keeps the accounts in Needs action", async () => {
    const heard = async (user: AuthUser) =>
      (await bell({ ...user, employmentId: null })).filter((i) => i.href.includes(a.id)).map((i) => i.text);
    expect(await heard(head)).toContain(`Cash difference to close: ${formatDate(DAY)}, Cash in hand short 50.00`);
    for (const other of [keeper, admin])
      expect((await heard(other)).filter((t) => t.startsWith("Cash difference"))).toEqual([]);
    const { actions } = await accountsDashboard(db(), [{ id: a.id, name: "A", goLive: GO_LIVE, yearMonth: 4 }], TODAY);
    expect(actions.map((x) => x.text).filter((t) => t.includes(formatDate(DAY)))).toEqual([
      `${formatDate(DAY)} sent to super admin: Cash in hand short 50.00`,
    ]);
  });

  it("closes by the super admin, whose figures are worked out again", async () => {
    session.user = head;
    expect(await send(closeDayAction, { ...counted, [`box.${a.account.cash}.shown`]: "1455300" })).toBe("moved");
    expect(await send(closeDayAction, counted)).toBe("ok");
    session.user = keeper;
    expect(await waitingCounts(db(), a.id)).toEqual([]);
    expect((await page(DAY)).count).toBeNull();
  });

  it("books the difference, and closes the empty days before with it", async () => {
    expect(await balance(a, "cash")).toBe(14_603);
    expect((await entries(a.id)).filter((e) => e.kind === "cash_difference")).toEqual([
      { kind: "cash_difference", day: DAY, late: false, lines: { cash: -50, cash_over_short: 50 } },
    ]);
    const rows = await db()
      .select({
        day: dayClose.day,
        should: dayCloseBox.expectedFils,
        counted: dayCloseBox.countedFils,
        reason: dayCloseBox.reason,
      }) // prettier-ignore
      .from(dayClose)
      .innerJoin(dayCloseBox, eq(dayCloseBox.dayCloseId, dayClose.id))
      .where(eq(dayClose.institutionId, a.id))
      .orderBy(asc(dayClose.day));
    expect(rows).toEqual([
      ...[GO_LIVE, ago(3), ago(2)].map((day) => ({ day, should: 28_962_00, counted: 28_962_00, reason: null })),
      { day: DAY, should: 14_653_00, counted: 14_603_00, reason: "Wrong change given" },
    ]);
    const handed = await db().select().from(dayCloseCollector).where(eq(dayCloseCollector.institutionId, a.id));
    expect(handed.map((h) => [h.userId, h.mode, h.receiptsFils, h.handedFils]).sort()).toEqual([
      [hana.id, "cash", 4200_00, 4200_00],
      [lina.id, "cash", 1575_00, 1525_00],
    ]);
    const closed = await page(DAY);
    expect(closed.closed?.by).toBe("Demo Super Admin");
    // the closed page shows the count, not a box that already took the difference
    expect(closed.boxes[0]).toMatchObject({ shouldHold: 14_653_00, counted: 14_603_00, reason: "Wrong change given" });
    expect((await page()).day).toBe(TODAY);
    // a box that Setup adds later is counted from today on, and does not appear on the closed day
    const [box] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookAccount)
        .values({ institutionId: a.id, type: "petty_cash", name: "Example box", holder: "Example" })
        .returning({ id: bookAccount.id }),
    );
    expect((await page()).boxes).toHaveLength(2);
    expect((await page(DAY)).boxes).toHaveLength(1);
    await withActor(SUPER, "test", (tx) =>
      tx.update(bookAccount).set({ isActive: false }).where(eq(bookAccount.id, box.id)),
    );
  });

  it("takes no more cash that day, but a purchase found later takes the place of the shortage", async () => {
    const choices = await formChoices(db(), a.id);
    const tape = { form: "expense", category: choices.categories[0].value, what: "Tape", beforeVat: "40", vat: "" };
    expect(await send(addEntryAction, { ...tape, date: DAY, money: a.account.cash })).toBe("day_closed");
    const difference = choices.money.find((m) => m.label === `Cash difference, ${formatDate(DAY)}`)!.value;
    expect(await send(addEntryAction, { ...tape, date: TODAY, money: difference })).toBe("ok");
    expect(await balance(a, "cash")).toBe(14_603);
    expect(await balance(a, "cash_over_short")).toBe(10);
    expect(await send(addEntryAction, { ...tape, date: TODAY, money: difference })).not.toBe("ok"); // 10 is left
  });

  it("keeps a flag with the collector and the books' keepers until a note settles it", async () => {
    expect(await openFlags(hana)).toEqual([]);
    const [flag] = await openFlags(lina);
    expect(flag).toMatchObject({ note: "Cash is 50 short", day: DAY, collector: "Demo Officer (Both)" });
    expect((await openFlags(keeper)).map((f) => f.id)).toEqual([flag.id]);
    // moved to another institution, they no longer see it
    expect(await openFlags(authUserFor(lina.id, "admission_officer", crypto.randomUUID()))).toEqual([]);
    const settle = { flagId: flag.id, note: "Wrong change, agreed" };
    session.user = hana;
    expect(await send(settleFlagAction, settle)).toBe("settled");
    expect(await send(closeDayAction, { day: TODAY })).toBe("out_of_scope");
    session.user = lina;
    expect(await send(settleFlagAction, settle)).toBe("ok");
    session.user = keeper;
    expect(await openFlags(lina)).toEqual([]);
    expect((await page(DAY)).documents[3].flag).toMatchObject({ settledNote: "Wrong change, agreed" });
  });

  it("settles a flag with its receipt's cancel, and nobody hands that money over", async () => {
    const { paymentId } = await take(hana, 1, 100, "cash", TODAY);
    const fee = (await page(TODAY)).documents.at(-1)!;
    expect(await send(flagReceiptAction, { entryId: fee.id, note: "Typed twice" })).toBe("ok");
    const r = await cancelReceipt(ADMIN, cancelInput.parse({ paymentId, reason: "Typed twice" }), TODAY);
    expect(r.ok).toBe(true);
    const [flag] = await db()
      .select()
      .from(receiptFlag)
      .where(and(eq(receiptFlag.institutionId, a.id), eq(receiptFlag.entryId, fee.id)));
    expect(flag).toMatchObject({ settledNote: "Receipt cancelled", settledBy: ADMIN.id });
    const p = await page(TODAY);
    expect(p.documents.map((d) => [d.kind, d.fils])).toEqual([
      ["fee", 100_00],
      ["fee_cancel", -100_00],
    ]);
    expect(p.collectors).toEqual([]);
    expect(p.boxes[0].shouldHold).toBe(14_603_00);
  });

  it("counts cash chosen for a payment taken another way", async () => {
    await take(lina, 0, 50, "other", TODAY);
    const item = (await page(TODAY)).documents.at(-1)!.unplaced!;
    expect(await send(chooseAccountAction, { item, account: a.account.cash })).toBe("ok");
    expect((await page(TODAY)).boxes[0].shouldHold).toBe(14_653_00);
  });

  it("leaves a cheque that has not cleared where it is", async () => {
    await take(lina, 0, 50, "cheque", TODAY);
    const [cheque] = await db()
      .select({ id: bookItem.id })
      .from(bookItem)
      .where(and(eq(bookItem.institutionId, a.id), eq(bookItem.accountId, a.account.cheque_waiting)));
    expect(await send(chooseAccountAction, { item: cheque.id, account: a.account.cash })).toBe("not_found");
    expect(await balance(a, "cheque_waiting")).toBe(50);
  });

  it("sets cash chosen for a payment of a counted day against that day's surplus first", async () => {
    await take(lina, 0, 50, "other", TODAY);
    const item = (await page(TODAY)).documents.at(-1)!.unplaced!;
    const over = await balance(a, "cash_over_short");
    const box = `box.${a.account.cash}`;
    // the 50 lies in the box already, and the count finds 30 of it
    const counted = await filled(TODAY, "14,683.00", { [`${box}.reason`]: "Not known yet" });
    session.user = head;
    expect(await send(closeDayAction, counted)).toBe("ok");
    session.user = keeper;
    expect(await balance(a, "cash_over_short")).toBe(over - 30);
    // money of the evening after the count was not in the box yet: the surplus is not its own
    await take(lina, 0, 40, "other", TODAY);
    const [evening] = await db()
      .select({ id: bookItem.id })
      .from(bookItem)
      .where(and(eq(bookItem.institutionId, a.id), eq(bookItem.openedOn, nextDay(TODAY))));
    expect(await send(chooseAccountAction, { item: evening.id, account: a.account.cash })).toBe("ok");
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "account_choice", lines: { cash: 40, to_check: -40 } });
    expect(await balance(a, "cash_over_short")).toBe(over - 30);
    // the day is closed: Money on its way still offers the choice, and no Add form offers the amount instead
    const { toCheck, places } = await onItsWay(db(), a.id);
    expect(toCheck).toMatchObject([{ item, fils: 50_00, receipt: true }]);
    expect(places.map((p) => p.value)).toContain(a.account.cash);
    expect((await formChoices(db(), a.id)).money.map((m) => m.value)).not.toContain(item);
    expect(await send(chooseAccountAction, { item, account: a.account.cash })).toBe("ok");
    expect((await entries(a.id)).at(-1)).toMatchObject({
      kind: "account_choice",
      late: true,
      lines: { cash_over_short: 30, cash: 20, to_check: -50 },
    });
  });

  it("is kept by the database: a closed day's counts, and a flag once it is settled", async () => {
    const write = (q: ReturnType<typeof sql>) =>
      withActor(SUPER, "test", (tx) => tx.execute(q)).then(
        () => "written",
        (e: { cause?: Error }) => e.cause?.message,
      );
    const own = sql`institution_id = ${a.id}`;
    for (const t of ["day_close_box", "day_close_collector"]) {
      const table = sql.identifier(t);
      const kept = `${t} rows are kept: a correction is a new row`;
      expect(await write(sql`update ${table} set institution_id = institution_id where ${own}`)).toBe(kept);
      expect(await write(sql`delete from ${table} where ${own}`)).toBe(kept);
      expect(await write(sql`truncate ${table}`)).toMatch(/rows are kept/);
    }
    const settled = sql`${own} and settled_at is not null`;
    expect(await write(sql`update receipt_flag set note = 'Other' where ${settled}`)).toBe("books_flag_settled");
    expect(await write(sql`delete from receipt_flag where ${settled}`)).toBe("books_flag_settled");
    expect(await write(sql`truncate receipt_flag`)).toMatch(/rows are kept/);
  });
});
