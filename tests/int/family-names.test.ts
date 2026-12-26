import "./setup";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { familyBell } from "@/lib/db/family/bell";
import { familyTabs } from "@/lib/db/family/children";
import { childFees, familyFees } from "@/lib/db/family/fees";
import { familyCirculars } from "@/lib/db/family/reads";
import { remindable } from "@/lib/db/family/reminders";
import { circular, studentRemark } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { SUPER } from "./books";
import { OFFICER, RLC, YEAR } from "./forms";
import { portal, type Child } from "./family-portal";

// Two children of one family who share a first name, and a brother who does not: every place that names more than one
// child gives the two their whole names. Payment pages: online-refusals; the question of next year: rereg-open.
const TAG = `names-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const [MARIAM, NOOR] = [`Aisha Mariam ${TAG}`, `Aisha Noor ${TAG}`];
const ALL = [MARIAM, NOOR, "Bilal"];
let noor: Child;
let mariam: Child;

beforeAll(async () => {
  const email = `one.${TAG}@example.com`;
  noor = await p.admit(email, { studentName: NOOR });
  mariam = await p.admit(email, { studentName: MARIAM, dob: "2016-06-06" });
  const bilal = await p.admit(email, { studentName: `Bilal ${TAG}`, dob: "2015-06-06" });
  await p.pay(mariam, 100);
  await p.pay(bilal, 100);
  const own = { institutionId: RLC, academicYearId: YEAR };
  const remark = { ...own, kind: "remark" as const, text: "Fictional", addedBy: OFFICER };
  const addedAt = new Date("2027-10-19T09:00:00+04:00");
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(studentRemark).values([
      { ...remark, enrolmentId: mariam.enrolmentId, addedAt },
      { ...remark, enrolmentId: bilal.enrolmentId, addedAt },
    ]);
    await tx.insert(circular).values({ ...own, readers: "parents", sender: "academic", title: TAG, text: "Fictional", postedBy: OFFICER }); // prettier-ignore
  });
}, 60_000);
afterAll(() => p.cleanup());

describe("two children of one first name", () => {
  it("on Fees: the rows, the payments and the terms opened", async () => {
    const { tables, payments } = await familyFees(noor, DAY);
    expect(tables.flatMap((t) => t.rows.map((r) => r.name))).toEqual(ALL);
    expect(payments.map((x) => x.child).sort()).toEqual([MARIAM, "Bilal"]);
    expect((await childFees(noor, noor.enrolmentId, DAY))!.name).toBe(NOOR);
  });

  it("on the tabs, the Child picker and a circular", async () => {
    const { tabs, children } = (await familyTabs(noor, undefined, DAY))!;
    expect(tabs.map((t) => t.label)).toEqual(ALL);
    expect(children.map((c) => c.name)).toEqual(ALL);
    const mine = (await familyCirculars(noor)).find((c) => c.title === TAG)!;
    expect(mine.for).toBe(`${MARIAM}, ${NOOR} and Bilal`);
  });

  it("on the bell", async () => {
    const texts = (await familyBell(noor, new Date(`${DAY}T10:00:00+04:00`))).map((i) => i.text);
    expect(texts.filter((t) => t.startsWith("New remark")).sort()).toEqual([
      `New remark for ${MARIAM}`,
      "New remark for Bilal",
    ]);
  });

  it("in the reminder on the 28th", async () => {
    const mail = (await remindable("2027-10-28")).find((f) => f.familyId === noor.familyId)!;
    expect(mail.lines.map((l) => l.name).sort()).toEqual(ALL);
  });
});
