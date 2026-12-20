import "./setup";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stamp } from "@/lib/books/seen";
import { db, type Tx } from "@/lib/db/client";
import { holidaysOf, leaveList, leaveMonths, leavePeople, leaveStamp, leavesOf } from "@/lib/db/hr/leave";
import { changeLog, holiday, staffAccess, staffEmployment, staffLeave } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { leaveDays, leaveTotals, schoolYear } from "@/lib/hr/days";
import { holidaysInput, leaveInput, verifyInput } from "@/lib/validators/hr";
import { addLeave, removeLeave, saveHolidays, verifyLeave } from "@/lib/workflows/hr/leave";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { broken, code, OFFICER } from "./forms";
import { cleanStaff, testStaff } from "./staff";
import { authUserFor } from "./users";

// M18 task 4: holidays and leave (H6, H13; remaining-portals §1.4).
let a: TestBooks;
let b: TestBooks;
let sara: string; // has the Teacher role
let omar: string; // has none
const years = {} as Record<"2027" | "2028", string>;
const hr = () => authUserFor(SUPER, "hr", a.id);
beforeAll(async () => {
  [a, b] = [await testBooks("HVA", null), await testBooks("HVB", null)];
  for (const y of ["2027", "2028"] as const)
    years[y] = await yearAt(a.id, { label: `${y}-${+y + 1}`, startDate: `${y}-04-01`, endDate: `${+y + 1}-03-31` });
  sara = await testStaff(a.id, { fullName: "Sara Example", userId: OFFICER });
  omar = await testStaff(a.id, { fullName: "Omar Example" });
  await withActor(SUPER, "test", (tx) =>
    tx.insert(staffAccess).values({ userId: OFFICER, institutionId: a.id, role: "teacher" }),
  );
});
afterAll(async () => {
  await db().delete(staffAccess).where(eq(staffAccess.institutionId, a.id));
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const add = async (employmentId: string, from: string, to = from, over: object = {}, who = hr()) =>
  code(await addLeave(who, leaveInput.parse({ employmentId, length: "days", from, to, ...over })));
const leaveOf = async (employmentId: string, from: string) =>
  (await db().select().from(staffLeave).where(and(eq(staffLeave.employmentId, employmentId), eq(staffLeave.fromDate, from))))[0]; // prettier-ignore
const verify = async (id: string, values: object, seen?: string) => {
  const [l] = await db().select().from(staffLeave).where(eq(staffLeave.id, id));
  return code(await verifyLeave(SUPER, id, verifyInput.parse({ seen: seen ?? leaveStamp(l), ...values })));
};
const holidays = async (values: object, year: keyof typeof years = "2027") => {
  const { from, to } = schoolYear(`${year}-04-01`);
  const seen = stamp(await holidaysOf(a.id, { from, to }));
  return code(
    await saveHolidays(SUPER, holidaysInput.parse({ institutionId: a.id, year: years[year], seen, ...values })),
  );
};

describe("holidays (H13)", () => {
  it("one list for each institution and year; a holiday over the turn of the year is in both", async () => {
    expect(await holidays({ newFrom: "2027-12-02", newTo: "2027-12-03", newName: "National Day" })).toBe("ok");
    expect(await holidays({ newFrom: "2028-03-27", newTo: "2028-04-07", newName: "Spring break" })).toBe("ok");
    expect((await holidaysOf(a.id, schoolYear("2027-10-01"))).map((h) => h.name)).toEqual(["National Day", "Spring break"]); // prettier-ignore
    expect((await holidaysOf(a.id, schoolYear("2028-10-01"))).map((h) => h.name)).toEqual(["Spring break"]);
    expect(await holidaysOf(b.id)).toEqual([]);
  });

  it("a holiday is in the academic year it is written in, and the year is the institution's own (DR-55)", async () => {
    expect(await holidays({ newFrom: "2028-04-10", newName: "Too late" })).toBe("not_in_year");
    expect(await holidays({ newFrom: "2028-04-10", newName: "Too early" }, "2027")).toBe("not_in_year");
    const theirs = await yearAt(b.id);
    expect(await holidays({ newFrom: "2027-12-01", newName: "Not ours", year: theirs })).toBe("not_found");
  });

  it("a date is changed, one added by mistake is removed, and a save over somebody else's change is refused", async () => {
    const [, spring] = await holidaysOf(a.id);
    const row = { from: { [spring.id]: "2028-03-28" }, to: { [spring.id]: "2028-04-07" }, name: { [spring.id]: "Spring break" } }; // prettier-ignore
    expect(await holidays(row)).toBe("ok");
    expect(await holidays({ ...row, seen: "older" })).toBe("stale");
    expect((await holidaysOf(a.id))[1].from).toBe("2028-03-28");
    const seen = stamp(await holidaysOf(a.id, schoolYear("2027-04-01")));
    const named = (name: string) => holidays({ ...row, from: { [spring.id]: "2028-03-28" }, name: { [spring.id]: name }, seen }); // prettier-ignore
    expect((await Promise.all([named("Eid"), named("Spring")])).sort()).toEqual(["ok", "stale"]); // at the same moment
    expect(await holidays({ ...row, remove: { [spring.id]: "on" } })).toBe("ok");
    expect((await holidaysOf(a.id)).map((h) => h.name)).toEqual(["National Day"]);
    const [kept] = await db().select().from(holiday).where(eq(holiday.id, spring.id));
    expect(kept.removedAt).not.toBeNull(); // off the list, and still in the record (DR-36)
  });
});

describe("entering a leave (H6)", () => {
  it("Sara's long leave counts 28 days, the holidays and weekends left out", async () => {
    expect(await add(sara, "2027-11-01", "2027-12-10", { long: "on" })).toBe("ok");
    const [row] = await leaveList(a.id, { from: "2027-11-01" });
    expect(row).toMatchObject({ name: "Sara Example", long: true, half: false, decision: null });
    expect(leaveDays(row, await holidaysOf(a.id))).toBe(28);
  });

  it("one person's leaves never overlap, also when two are entered at the same moment", async () => {
    expect(await add(sara, "2027-12-10")).toBe("overlap");
    expect(await add(sara, "2027-10-29", "2027-11-01")).toBe("overlap");
    const both = await Promise.all([add(omar, "2027-10-04"), add(omar, "2027-10-04", "2027-10-05")]);
    expect(both.sort()).toEqual(["ok", "overlap"]);
    // past the screens too (DR-36)
    const straight = (tx: Tx) => tx.insert(staffLeave).values({ employmentId: sara, fromDate: "2027-12-10", toDate: "2027-12-13" }); // prettier-ignore
    expect(await broken(withActor(SUPER, "test", straight))).toBe("staff_leave_no_overlap");
  });

  it("a day that is no working day, or not employed, is refused", async () => {
    expect(await add(omar, "2027-10-23", "2027-10-24")).toBe("no_working_day");
    expect(await add(omar, "2027-12-02")).toBe("no_working_day");
    expect(await add(omar, "2025-01-14")).toBe("not_employed");
    const left = await testStaff(a.id, { lastDay: "2027-10-15", leavingReason: "resigned" });
    expect(await add(left, "2027-10-15", "2027-10-18")).toBe("not_employed");
    expect(await add(left, "2027-10-15")).toBe("ok");
  });

  it("the coordinator and the institution admin enter a teacher's, and nobody else's", async () => {
    const coordinator = authUserFor(OFFICER, "academic_coordinator", a.id);
    expect(await add(sara, "2027-10-12", "2027-10-13", {}, coordinator)).toBe("ok");
    expect(await add(omar, "2027-10-12", "2027-10-13", {}, coordinator)).toBe("not_a_teacher");
    expect(await add(omar, "2027-10-12", "2027-10-13", { long: "on" })).toBe("not_a_teacher"); // long leave is a teacher's
    expect(await add(sara, "2027-10-20", "2027-10-20", { length: "half" }, authUserFor(OFFICER, "institution_admin", a.id))).toBe("ok"); // prettier-ignore
    expect(await leavePeople(a.id, "2027-10-16")).toEqual([
      expect.objectContaining({ name: "Omar Example", teacher: false }),
      expect.objectContaining({ name: "Sara Example", teacher: true }),
    ]);
  });
});

describe("verifying it", () => {
  it("is decided, changed and taken back, with who and when", async () => {
    const { id } = await leaveOf(sara, "2027-10-12");
    expect(await verify(id, { decision: "paid_medical", certificate: "on" })).toBe("ok");
    const first = await leaveOf(sara, "2027-10-12");
    expect(first).toMatchObject({ decision: "paid_medical", verifiedBy: SUPER, unpaidFrom: null });
    expect(first.verifiedAt).not.toBeNull();
    expect(await verify(id, { decision: "unpaid", unpaidFrom: "allowances" }, "older")).toBe("stale");
    expect(await verify(id, { decision: "unpaid", unpaidFrom: "allowances" })).toBe("ok");
    expect(await leaveOf(sara, "2027-10-12")).toMatchObject({ decision: "unpaid", unpaidFrom: "allowances" });
    expect(await verify(id, { decision: "none" })).toBe("ok");
    expect(await leaveOf(sara, "2027-10-12")).toMatchObject({ decision: null, unpaidFrom: null, verifiedAt: null });
    expect(await verify(id, { decision: "paid_special", reason: "Family funeral" })).toBe("ok");
    const log = await db().select().from(changeLog).where(and(eq(changeLog.rowId, id), eq(changeLog.reason, "verify_leave"))); // prettier-ignore
    expect(log.length).toBeGreaterThanOrEqual(4);
  });

  it("the database refuses a special reason without words, and an unpaid day off nothing", async () => {
    const { id } = await leaveOf(sara, "2027-10-12");
    const write = (set: object) => withActor(SUPER, "test", (tx) => tx.update(staffLeave).set(set).where(eq(staffLeave.id, id))); // prettier-ignore
    await expect(write({ reason: " " })).rejects.toThrow();
    await expect(write({ decision: "unpaid", reason: null })).rejects.toThrow();
  });

  it("one entered by mistake leaves the list, makes room again, and stays in the record", async () => {
    const { id } = await leaveOf(omar, "2027-10-04");
    expect(code(await removeLeave(SUPER, id))).toBe("ok");
    expect(code(await removeLeave(SUPER, id))).toBe("not_found");
    expect(await verify(id, { decision: "unpaid", unpaidFrom: "basic" })).toBe("not_found");
    expect((await leaveList(a.id, { from: "2027-10-01", person: omar })).length).toBe(0);
    expect(await add(omar, "2027-10-04")).toBe("ok");
    expect((await db().select().from(staffLeave).where(eq(staffLeave.employmentId, omar))).length).toBe(2);
  });
});

describe("the list and the year", () => {
  it("shows the month asked for and later, and what is still to verify whatever its month", async () => {
    const names = async (f: Parameters<typeof leaveList>[1]) => (await leaveList(a.id, f)).map((l) => `${l.name} ${l.from}`); // prettier-ignore
    expect(await names({ from: "2027-12-01" })).toEqual([
      "Sara Example 2027-11-01", // runs into December
      "Sara Example 2027-10-20",
      "Khadija Example 2027-10-15",
      "Omar Example 2027-10-04",
    ]);
    expect(await names({ from: "2027-10-01", state: "paid" })).toEqual(["Sara Example 2027-10-12"]);
    expect(await names({ from: "2027-11-01", state: "paid" })).toEqual([]);
    expect(await leaveMonths(a.id, "2027-12-05")).toEqual(["2027-12", "2027-11", "2027-10"]);
    expect(await leaveList(b.id, { from: "2027-01-01" })).toEqual([]);
  });

  it("counts a person's days off in the school year", async () => {
    const year = schoolYear("2027-10-25");
    const totals = leaveTotals(await leavesOf(sara, year), year, await holidaysOf(a.id));
    expect(totals).toEqual({ off: 30.5, paid: 2, unpaid: 0, open: 28.5 });
  });

  it("every leave is in the change log", async () => {
    const ids = (await db().select({ id: staffLeave.id }).from(staffLeave).innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId)).where(eq(staffEmployment.institutionId, a.id))).map((l) => l.id); // prettier-ignore
    const logged = await db().select({ id: changeLog.rowId }).from(changeLog).where(inArray(changeLog.rowId, ids));
    expect(new Set(logged.map((l) => l.id)).size).toBe(ids.length);
  });
});
