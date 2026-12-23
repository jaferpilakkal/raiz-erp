import "./setup";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { collectionList } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { circular, leaveRequest, studentAbsence } from "@/lib/db/schema";
import { familyHome, greeting } from "@/lib/db/family/home";
import { withActor } from "@/lib/db/with-actor";
import { SUPER } from "./books";
import { OFFICER, RLC, RZG, YEAR, YEARS, yearOf } from "./forms";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 task 4.2: Home's figure is Fee accounts' own, the child recorded away, each card's class and the newest
// three circulars. One family with two children at Raiz Learning Centre and one at Raiz Global.
const TAG = `s4hm-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25"; // a Monday
let aisha: Child;
let bilal: Child;
let zayd: Child;
let family: { familyId: string; name: string };

const email = `home.${TAG}@example.com`.toLowerCase();

async function post(at: string, title: string, when: string) {
  await withActor(
    SUPER,
    "test",
    (tx) =>
    tx.insert(circular).values({ institutionId: at, academicYearId: yearOf(at), readers: "parents", sender: "academic", title: `${TAG} ${title}`, text: "Fictional", postedBy: OFFICER, postedAt: new Date(when) }), // prettier-ignore
  );
}

beforeAll(async () => {
  aisha = await p.admit(email, { studentName: `Aisha ${TAG}` });
  bilal = await p.admit(email, { studentName: `Bilal ${TAG}`, dob: "2016-06-06" });
  zayd = await p.atGlobal(email, { studentName: `Zayd ${TAG}` });
  family = { familyId: aisha.familyId, name: "Fictional Father" };
  await p.allocate(aisha, "Noor Example");
  await p.allocate(bilal);
  await p.pay(aisha, 1000);
  await post(RZG, "older", "2027-10-01T08:00:00Z");
  await post(RLC, "one", "2027-10-02T08:00:00Z");
  await post(RLC, "two", "2027-10-03T08:00:00Z");
  await post(RZG, "three", "2027-10-04T08:00:00Z");
}, 60_000);
afterAll(async () => await p.cleanup());

const cardOf = async (child: Child, day = DAY) =>
  (await familyHome(family, day)).cards.find((c) => c.year.enrolmentId === child.enrolmentId)!;

describe("Home", () => {
  it("says good morning, afternoon or evening by the clock in Dubai", () => {
    expect(greeting(new Date("2027-10-25T07:59:00Z"))).toBe("Good morning"); // 11:59 in Dubai
    expect(greeting(new Date("2027-10-25T08:00:00Z"))).toBe("Good afternoon");
    expect(greeting(new Date("2027-10-25T13:00:00Z"))).toBe("Good evening");
    expect(greeting(new Date("2027-10-24T20:30:00Z"))).toBe("Good morning");
  });

  it("asks to pay what Fee accounts' monthly view says, at both institutions", async () => {
    const office = authUserFor(SUPER, "super_admin");
    for (const day of [DAY, "2027-04-10", "2028-03-31"]) {
      const list = await collectionList(office, { yearIds: YEARS, month: day.slice(0, 7) }, day);
      const ids = [aisha, bilal, zayd].map((c) => c.enrolmentId);
      const rows = list.all.filter((r) => ids.includes(r.id));
      expect(rows).toHaveLength(3);
      const owed = rows.reduce((sum, r) => sum + r.pending, 0);
      expect(owed).toBeGreaterThan(0);
      const home = await familyHome(family, day);
      expect(home.toPay).toEqual({ amount: owed, by: expect.stringContaining(day.slice(0, 7)) });
    }
    expect((await familyHome(family, DAY)).toPay!.by).toBe("2027-10-31");
    expect((await familyHome(family, DAY)).greeting).toMatch(/^Good (morning|afternoon|evening), Fictional$/);
  });

  it("shows a card for each child, by name, with the class and its teacher", async () => {
    const home = await familyHome(family, DAY);
    expect(home.cards.map((c) => c.year.enrolmentId)).toEqual([aisha, bilal, zayd].map((c) => c.enrolmentId));
    expect(await cardOf(aisha)).toMatchObject({ teachers: { classTeacher: "Noor Example", acting: null }, leftOn: null }); // prettier-ignore
    expect((await cardOf(bilal)).teachers).toEqual({ classTeacher: null, acting: null });
    expect((await cardOf(zayd)).teachers).toBeNull(); // no division yet
    expect((await cardOf(zayd)).year).toMatchObject({ divisionName: null, institutionId: RZG });
  });

  it("says a child was away today only when no leave was approved or is waiting", async () => {
    const own = { enrolmentId: aisha.enrolmentId, institutionId: RLC, academicYearId: YEAR };
    expect((await cardOf(aisha)).away).toBe(false);
    await withActor(SUPER, "test", (tx) => tx.insert(studentAbsence).values({ ...own, day: DAY, recordedBy: OFFICER }));
    expect((await cardOf(aisha)).away).toBe(true);
    expect((await cardOf(aisha, "2027-10-26")).away).toBe(false);
    const [asked] = await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(leaveRequest).values({ ...own, fromDate: DAY, toDate: DAY, reason: "Fictional", askedBy: OFFICER }).returning(), // prettier-ignore
    );
    expect((await cardOf(aisha)).away).toBe(false); // waiting
    await db().execute(sql`update leave_request set outcome = 'approved', answered_by = ${OFFICER}, answered_at = now() where id = ${asked!.id}`); // prettier-ignore
    await db().execute(sql`update student_absence set request_id = ${asked!.id} where enrolment_id = ${aisha.enrolmentId}`); // prettier-ignore
    expect((await cardOf(aisha)).away).toBe(false); // approved
  });

  it("lists the newest three circulars once each, with the children they are for", async () => {
    const home = await familyHome(family, DAY);
    const mine = home.circulars.map((c) => ({ title: c.title.slice(TAG.length + 1), for: c.for }));
    expect(mine).toEqual([
      { title: "three", for: "Zayd" },
      { title: "two", for: "Aisha and Bilal" },
      { title: "one", for: "Aisha and Bilal" },
    ]);
  });
});
