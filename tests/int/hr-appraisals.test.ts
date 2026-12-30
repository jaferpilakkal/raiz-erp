import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { appraisalList, appraisalOf, appraisalsOf, pointsOf, warningList, warningsOf } from "@/lib/db/hr/appraisals";
import { hrYears, inYear } from "@/lib/db/hr/years";
import { salariesOf } from "@/lib/db/hr/staff";
import { appraisal, staffAccess, staffWarning } from "@/lib/db/schema";
import { today } from "@/lib/db/applications";
import { withActor } from "@/lib/db/with-actor";
import { appraisalPdf } from "@/lib/documents/read";
import { average } from "@/lib/hr/appraisal";
import { monthsFrom } from "@/lib/hr/days";
import {
  addWarningInput,
  fillAppraisalInput,
  finishAppraisalInput,
  startAppraisalInput,
  warningsInput,
} from "@/lib/validators/hr";
import {
  fillAppraisal,
  finishAppraisal,
  finishStamp,
  removeAppraisal,
  sendBackAppraisal,
  startAppraisal,
} from "@/lib/workflows/hr/appraisals";
import { addWarning, saveWarnings, warningsStamp } from "@/lib/workflows/hr/warnings";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, testStaff } from "./staff";
import { authUserFor } from "./users";

// M18 task 9: appraisals and warnings (H10, H11; remaining-portals §3.11, §3.12).
let a: TestBooks;
let b: TestBooks;
let salma: string; // teaches at the other institution
let hana: string; // has no login
const year = today().slice(0, 4);
const coordinator = () => authUserFor(SUPER, "academic_coordinator", b.id);
const hr = () => authUserFor(SUPER, "hr", a.id);

beforeAll(async () => {
  [a, b] = [await testBooks("APA", null), await testBooks("APB", null)];
  salma = await testStaff(a.id, { fullName: "Salma Example", userId: OFFICER });
  hana = await testStaff(a.id, { fullName: "Hana Example" });
  await withActor(SUPER, "test", (tx) =>
    tx.insert(staffAccess).values({ userId: OFFICER, institutionId: b.id, role: "teacher" }),
  );
});
afterAll(async () => {
  await db().delete(staffAccess).where(eq(staffAccess.institutionId, b.id));
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const months = { from: `${year}-01`, to: `${year}-12` };
const start = async (employmentId: string, over = {}) =>
  code(await startAppraisal(SUPER, startAppraisalInput.parse({ employmentId, ...months, ...over })));
const open = async (employmentId: string) => (await appraisalsOf(employmentId)).find((x) => x.state !== "finished")!;
const filled = async (employmentId: string, marks: number[]) => {
  const x = await open(employmentId);
  const points = await pointsOf(a.id, x.held);
  return fillAppraisalInput.parse({
    marks: Object.fromEntries(points.slice(0, marks.length).map((p, i) => [p.id, marks[i]])),
    wentWell: "Children look forward to her lessons.",
    improve: "Send the weekly plan on time.",
  });
};
const finish = async (id: string, raise: object = {}, seen?: string) => {
  const x = (await appraisalOf(id))!;
  const stamp = seen ?? finishStamp(x, await salariesOf(x.employmentId));
  return code(await finishAppraisal(SUPER, id, finishAppraisalInput.parse({ seen: stamp, ...raise })));
};

describe("a teacher's appraisal (H10)", () => {
  it("is started once, and a coordinator where the person teaches fills it in", async () => {
    expect(await start(salma, { from: "2024-01", to: "2024-12" })).toBe("before_joining");
    expect(await start(salma)).toBe("ok");
    expect(await start(salma)).toBe("open");
    const { id } = await open(salma);
    expect((await appraisalList(b.id)).map((x) => x.name)).toEqual(["Salma Example"]); // the coordinator's list
    const marks = await filled(salma, [4, 5, 4, 4, 4]);
    expect(code(await fillAppraisal(hr(), id, marks))).toBe("not_found"); // HR is not who fills in a teacher's
    expect(code(await fillAppraisal(authUserFor(SUPER, "academic_coordinator", a.id), id, marks))).toBe("not_found");
    expect(code(await fillAppraisal(coordinator(), id, await filled(salma, [4, 5])))).toBe("points"); // two of five
    expect(await finish(id)).toBe("state"); // nothing to finish yet
    expect(code(await fillAppraisal(coordinator(), id, marks))).toBe("ok");
    expect(code(await fillAppraisal(coordinator(), id, marks))).toBe("filled");
    const x = (await appraisalOf(id))!;
    expect([x.state, average(x.marks!)]).toEqual(["to_finish", "4.2"]);
  });

  it("goes back with a note, keeping what was written, and is finished for good, its raise an ordinary salary", async () => {
    const { id } = await open(salma);
    expect(code(await sendBackAppraisal(SUPER, id, { note: "Say more about the plans." }))).toBe("ok");
    expect(await appraisalOf(id)).toMatchObject({ state: "to_fill", note: "Say more about the plans.", improve: "Send the weekly plan on time." }); // prettier-ignore
    expect(code(await fillAppraisal(coordinator(), id, await filled(salma, [4, 5, 4, 4, 5])))).toBe("ok");

    expect(await finish(id, {}, "seen before")).toBe("stale");
    const [before] = await salariesOf(salma);
    const next = monthsFrom(today().slice(0, 7), 2)[1];
    expect(await finish(id, { raise: "on", fromMonth: next, basic: String(before.basic + 300) })).toBe("ok");
    expect((await salariesOf(salma)).map((s) => [s.month, s.basic])).toEqual([
      [next, before.basic + 300],
      [before.month, before.basic],
    ]);
    const x = (await appraisalOf(id))!;
    expect(x).toMatchObject({ state: "finished", finishedOn: today(), note: null });
    expect(x.snapshot).toMatchObject({ name: "Salma Example", institution: { name: expect.any(String) } });
    expect(JSON.stringify(x.snapshot)).not.toContain(String(before.basic + 300)); // the PDF never shows the raise
    expect((await appraisalPdf(x.snapshot!)).subarray(0, 4).toString()).toBe("%PDF");

    expect(code(await removeAppraisal(SUPER, id))).toBe("appraisal_is_finished");
    const changed = db().update(appraisal).set({ improve: "Nothing" }).where(eq(appraisal.id, id));
    expect(await changed.catch((e: { cause?: Error }) => e.cause?.message)).toBe("appraisal_is_finished");
    expect(await start(salma, { to: year + "-06" })).toBe("overlap");
    const nextYear = String(Number(year) + 1);
    expect(await start(salma, { from: year + "-12", to: nextYear + "-06" })).toBe("overlap");
    // the next year's, and the same months again to put a finished one right
    for (const again of [{ from: nextYear + "-01", to: nextYear + "-12" }, {}]) {
      expect(await start(salma, again)).toBe("ok");
      expect(code(await removeAppraisal(SUPER, (await open(salma)).id))).toBe("ok");
    }
  });

  it("HR fills in for other staff, and nobody starts their own", async () => {
    expect(await start(hana)).toBe("ok");
    const { id } = await open(hana);
    expect(code(await fillAppraisal(coordinator(), id, await filled(hana, [4])))).toBe("not_found");
    const points = await pointsOf(a.id, []);
    expect(code(await fillAppraisal(hr(), id, await filled(hana, points.map(() => 4))))).toBe("ok"); // prettier-ignore
    const input = startAppraisalInput.parse({ employmentId: salma, ...months });
    expect(code(await startAppraisal(OFFICER, input))).toBe("own");
  });
});

describe("warnings (H11)", () => {
  it("one is added, put right behind the switch, and removed but kept in the database", async () => {
    const add = async (values: object) =>
      code(await addWarning(SUPER, addWarningInput.parse({ employmentId: hana, givenOn: today(), reason: "Late three times in one week", ...values }))); // prettier-ignore
    expect(await add({ givenOn: "2999-01-01" })).toBe("future");
    expect(await add({})).toBe("ok");
    const [w] = await warningsOf(hana);
    expect(w).toMatchObject({ reason: "Late three times in one week", hasFile: false, name: "Hana Example" });
    expect((await warningList(a.id)).map((x) => x.id)).toEqual([w.id]);
    expect(await warningList(b.id)).toEqual([]);

    const save = async (values: object, seen?: string) =>
      code(await saveWarnings(SUPER, hana, warningsInput.parse({ seen: seen ?? warningsStamp(await warningsOf(hana)), ...values }))); // prettier-ignore
    const same = { givenOn: { [w.id]: w.givenOn }, reason: { [w.id]: "Late twice" } };
    expect(await save(same, "seen before")).toBe("stale");
    expect(await save(same)).toBe("ok");
    expect((await warningsOf(hana))[0].reason).toBe("Late twice");
    expect(await save({ ...same, gone: { [w.id]: "on" } })).toBe("ok");
    expect(await warningsOf(hana)).toEqual([]);
    expect(await db().select().from(staffWarning).where(eq(staffWarning.id, w.id))).toHaveLength(1);
  });
});

it("a list's year is the employer's academic year, and a day between two years is in one (DR-55)", async () => {
  expect((await hrYears(b.id, "2027-05-01")).now).toMatchObject({ id: "", label: "2027-2028" }); // none entered yet
  const first = await yearAt(a.id, { label: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const second = await yearAt(a.id, { label: "2027-2028", startDate: "2027-09-01", endDate: "2028-06-30" });
  const years = await hrYears(a.id, "2027-02-01");
  expect([years.now.id, (await hrYears(a.id, "2027-06-15")).now.id]).toEqual([first, second]);
  const rows = ["2025-12-01", "2027-03-31", "2027-04-01", "2029-01-01"].map((on) => ({ on }));
  const of = (asked: unknown) => inYear(years, asked, rows, (r) => r.on);
  expect(of(undefined).rows.map((r) => r.on)).toEqual(["2025-12-01", "2027-03-31"]); // before the first one too
  expect(of(second).rows.map((r) => r.on)).toEqual(["2027-04-01", "2029-01-01"]); // and after the last
  expect(of("nonsense").offered.map((y) => y.id)).toEqual([second, first]);
  expect(inYear(years, undefined, [], () => "").offered.map((y) => y.id)).toEqual([first]);
});
