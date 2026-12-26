import "./setup";
import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { hrDashboard } from "@/lib/db/hr/dashboard";
import { leaveStamp } from "@/lib/db/hr/leave";
import { needsOf } from "@/lib/db/hr/needs";
import { draftOf, salaryMonths, seenIn } from "@/lib/db/hr/salaries";
import { appraisal, staffAccess, staffEmployment, staffLeave, staffMember, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { finalizeInput, paidInput, payAdvanceInput, verifyInput } from "@/lib/validators/hr";
import { finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { verifyLeave } from "@/lib/workflows/hr/leave";
import { removeStaff, takeBackLeaving } from "@/lib/workflows/hr/leaving";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { advance, leaveTaken, octoberEntries, octoberStaff, type Staff } from "./october";
import { addFile, cleanStaff, personOf, testStaff } from "./staff";

// M18 task 12: HR's home page on Monday 25 October 2027, as drawn (H1), at a school whose Accounts have not started.
const TODAY = "2027-10-25";
const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
let a: TestBooks;
let s: Staff;
const ok = async (r: Promise<{ ok: boolean }>) => expect(code((await r) as never)).toBe("ok");
const lines = async (day = TODAY) => (await hrDashboard(a.id, day)).needs.map((n) => [n.tag, n.text]);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-09-10T08:00:00Z") });
  a = await testBooks("HDB", null);
  s = await octoberStaff(a.id);
  const payOut = (id: string, date: string) => ok(payAdvance(SUPER, id, payAdvanceInput.parse({ date })));
  await payOut(await advance(a.id, s.Ahmed, "1000", 2, "2027-09"), "2027-09-10");
  on("2027-09-29");
  const seen = seenIn(await draftOf(a.id, "2027-09"));
  await ok(finalizeMonth(SUPER, finalizeInput.parse({ institutionId: a.id, month: "2027-09", seen })));
  on("2027-10-01");
  const [september] = (await salaryMonths(a.id, "2027-10-01")).runs;
  await ok(markPaid(SUPER, september.id, paidInput.parse({ paidOn: "2027-10-01" })));
  on(TODAY);
  await payOut(await octoberEntries(a.id, s), "2027-10-14");
  await leaveTaken(a.id, s.Yusuf, TODAY);
  await withActor(SUPER, "test", async (tx) => {
    // a long leave is a teacher's
    await tx.insert(staffAccess).values({ userId: OFFICER, institutionId: a.id, role: "teacher" });
    await tx
      .update(staffMember)
      .set({ userId: OFFICER })
      .where(eq(staffMember.id, await personOf(s.Sara, tx)));
  });
  await leaveTaken(a.id, s.Sara, "2027-11-01", { to: "2027-12-10", long: "on" });
  await withActor(SUPER, "test", async (tx) => {
    await addFile(tx, s.Bilal, { kind: "emirates_id", expiresOn: "2027-10-20" });
    await addFile(tx, s.Omar, { kind: "visa", expiresOn: "2027-11-09" });
    await addFile(tx, s.Omar, { kind: "passport", expiresOn: "2029-11-09" });
    await addFile(tx, s.Ibrahim, { kind: "visa", expiresOn: "2027-10-28" }); // they left
    await tx.update(staffEmployment).set({ contractEnds: "2027-12-18" }).where(eq(staffEmployment.id, s.Sara));
    const filled = {
      fromMonth: "2026-01-01",
      toMonth: "2026-12-01",
      startedOn: "2026-09-01",
      marks: [{ point: "Punctual", mark: 4 }],
      wentWell: "Kind to the children.",
      improve: "Plans on time.",
      filledOn: "2026-10-01",
      filledBy: SUPER,
    };
    const finished = (finishedOn: string) => ({ ...filled, state: "finished" as const, finishedOn, snapshot: {} });
    await tx.insert(appraisal).values([
      { ...filled, employmentId: s.Salma, state: "to_finish" },
      { ...finished("2026-10-20"), employmentId: s.Bilal },
      ...[s.Maryam, s.Ahmed, s.Omar, s.Sara, s.Yusuf, s.Rana, s.Lina, s.Hana].map((employmentId) => ({ ...finished("2027-06-30"), employmentId })), // prettier-ignore
    ]);
  });
});
afterAll(async () => {
  await db().delete(staffAccess).where(eq(staffAccess.institutionId, a.id));
  await cleanStaff([a.id]);
  await cleanBooks([a.id]);
  vi.useRealTimers();
});

it("Needs action reads as drawn, what is over first", async () => {
  const [{ name }] = await db().select({ name: userProfile.fullName }).from(userProfile).where(eq(userProfile.userId, SUPER)); // prettier-ignore
  expect(await lines()).toEqual([
    ["Expired", "Bilal Example's Emirates ID ended on 20 Oct 2027"],
    ["4 days", "Finalize the salaries of Oct 2027. The last working day is 29 Oct 2027"],
    ["4 days", "Ibrahim Example's last salary is due by 29 Oct 2027 (left on 15 Oct 2027)"],
    ["To verify", "Leave: Noor Example, 21 Oct 2027 to 22 Oct 2027"],
    ["To verify", "Leave: Yusuf Example, 25 Oct 2027"],
    ["To verify", "Long leave: Sara Example, 1 Nov 2027 to 10 Dec 2027"],
    ["15 days", "Omar Example's visa ends on 9 Nov 2027"],
    ["54 days", "Sara Example's contract ends on 18 Dec 2027"],
    ["To finish", `Salma Example's appraisal, filled in by ${name}`],
    ["Due", "No appraisal for a year: Bilal Example (last one 20 Oct 2026), Noor Example (none since joining)"],
  ]);
});

it("who is away, the month's salaries, and who joined and left", async () => {
  const d = await hrDashboard(a.id, TODAY);
  expect(d.away.map((l) => [l.name, l.jobTitle, l.decision])).toEqual([["Yusuf Example", "Office assistant", null]]);
  expect(d.salaries).toMatchObject({
    month: "2027-10",
    run: null,
    people: 12,
    advances: 1300_00,
    before: { month: "2027-09", paidOn: "2027-10-01", net: 57_500_00 },
  });
  expect([d.active, d.departments]).toEqual([12, [["Office", 12]]]);
  expect(d.joined.map((p) => [p.name, p.on])).toEqual([["Khadija Example", "2027-10-18"]]);
  expect(d.left.map((p) => [p.name, p.on])).toEqual([["Ibrahim Example", "2027-10-15"]]);
});

it("somebody who moved here waits for a job and a salary, in HR's list and in no draft (B2)", async () => {
  const b = await testBooks("HDC", null);
  try {
    const id = await testStaff(b.id, { fullName: "Hamza Example" });
    const r = await removeStaff(SUPER, id, { lastDay: TODAY, reason: "moved", to: a.id, keepsRoles: false });
    expect(code(r)).toBe("ok");
    const mine = async () => (await lines()).filter(([, text]) => text.includes("Hamza"));
    expect(await mine()).toEqual([
      ["To complete", "Complete the job and salary of Hamza Example, here from 26 Oct 2027"],
    ]);
    expect((await draftOf(a.id, "2027-10")).map((x) => x.name)).not.toContain("Hamza Example");
    await ok(takeBackLeaving(SUPER, id));
    expect(await mine()).toEqual([]);
  } finally {
    await cleanStaff([b.id]);
    await cleanBooks([b.id]);
  }
});

it("a line goes with its cause, and the next one comes", async () => {
  const leave = and(eq(staffLeave.employmentId, s.Yusuf), isNull(staffLeave.decision));
  const [l] = await db().select().from(staffLeave).where(leave);
  await ok(
    verifyLeave(SUPER, l.id, verifyInput.parse({ seen: leaveStamp(l), decision: "paid_medical", certificate: "on" })),
  );
  expect((await lines()).filter(([tag]) => tag === "To verify")).toHaveLength(2);
  expect((await lines("2027-10-24"))[1]).not.toContain("Finalize"); // from the 25th on

  on("2027-10-29");
  const seen = seenIn(await draftOf(a.id, "2027-10"));
  await ok(finalizeMonth(SUPER, finalizeInput.parse({ institutionId: a.id, month: "2027-10", seen })));
  const now = await lines("2027-10-29");
  expect(now).toContainEqual(["Not paid", "The salaries of Oct 2027 are not marked Paid yet"]);
  expect(now.filter(([, text]) => text.startsWith("Finalize"))).toEqual([]);
  const d = await hrDashboard(a.id, "2027-10-29");
  expect(d.salaries).toMatchObject({ month: "2027-10", run: { paidOn: null }, people: 12, before: { month: "2027-09" } }); // prettier-ignore
});

it("a person the change log never saw counts from the day they joined: the bell sorts by a date", async () => {
  const b = await testBooks("HDL", null);
  try {
    const id = await testStaff(b.id, { fullName: "Hamza Example", joinedOn: "2027-10-20" });
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(sql`delete from change_log where row_id = ${id}`);
      await tx.update(staffEmployment).set({ jobTitleId: null, departmentId: null }).where(eq(staffEmployment.id, id));
    });
    const line = (await needsOf(b.id, TODAY)).find((n) => n.key === `complete:${id}`);
    expect(line?.at).toEqual(new Date("2027-10-20T00:00:00+04:00"));
  } finally {
    await cleanStaff([b.id]);
    await cleanBooks([b.id]);
  }
});
