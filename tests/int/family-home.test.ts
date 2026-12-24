import "./setup";
import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { collectionList, leftBalance } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { circular, leaveRequest, studentAbsence } from "@/lib/db/schema";
import { familyYears } from "@/lib/db/family/children";
import { familyOwed } from "@/lib/db/family/fees";
import { familyHome, greeting } from "@/lib/db/family/home";
import { payLinkFor, paysOnline } from "@/lib/db/online";
import { withActor } from "@/lib/db/with-actor";
import { SUPER } from "./books";
import { createPayLink } from "@/lib/workflows/collection/online";
import { OFFICER, RLC, RZG, YEAR, YEARS, yearOf } from "./forms";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

const signedIn = vi.hoisted(() => ({ family: null as unknown }));
vi.mock("@/lib/auth/family", async (real) => ({
  ...(await real<typeof import("@/lib/auth/family")>()),
  requireFamily: async () => signedIn.family,
}));
const { default: HomePage } = await import("@/app/(family)/family/(home)/page");
const { default: FeesPage } = await import("@/app/(family)/family/(home)/fees/page");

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

  it("says a child was away today only when no leave was asked for it", async () => {
    const own = { enrolmentId: aisha.enrolmentId, institutionId: RLC, academicYearId: YEAR };
    expect((await cardOf(aisha)).away).toBe(false);
    await withActor(SUPER, "test", (tx) => tx.insert(studentAbsence).values({ ...own, day: DAY, recordedBy: OFFICER }));
    expect((await cardOf(aisha)).away).toBe(true);
    expect((await cardOf(aisha, "2027-10-26")).away).toBe(false);
    const ask = (over: Partial<typeof leaveRequest.$inferInsert> = {}) =>
      withActor(SUPER, "test", async (tx) => {
        const [r] = await tx.insert(leaveRequest).values({ ...own, fromDate: DAY, toDate: DAY, reason: "Fictional", askedBy: OFFICER, ...over }).returning(); // prettier-ignore
        return r!.id;
      });
    const answered = { answeredBy: OFFICER, answeredAt: new Date() };
    await ask({ outcome: "taken_back", ...answered });
    expect((await cardOf(aisha)).away).toBe(true); // as if never asked
    const asked = await ask();
    expect((await cardOf(aisha)).away).toBe(false); // waiting
    await db()
      .update(leaveRequest)
      .set({ outcome: "rejected", answerReason: "No", ...answered })
      .where(eq(leaveRequest.id, asked));
    expect((await cardOf(aisha)).away).toBe(false); // asked, though not allowed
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

describe("what a family owes for one year, against Fee accounts", () => {
  const office = authUserFor(SUPER, "super_admin");
  const owed = async (child: Child, day: string) =>
    (await familyOwed(await familyYears(child.familyId, day), day)).get(child.enrolmentId)!;
  const listed = async (child: Child, day: string, month?: string) =>
    (await collectionList(office, { yearIds: YEARS, month }, day)).all.find((r) => r.id === child.enrolmentId)!;
  const same = async (child: Child, day: string) =>
    expect(await owed(child, day)).toMatchObject({
      pending: (await listed(child, day)).pending,
      toMonth: (await listed(child, day, day.slice(0, 7))).pending,
    });
  const admit = (label: string) => p.admit(`${label}.${TAG}@example.com`.toLowerCase());

  it("a year to come, and one past its last day that is still open", async () => {
    const child = await admit("open");
    await same(child, "2027-01-15");
    await same(child, "2028-05-10");
    expect((await owed(child, "2028-05-10")).toMonth).toBeGreaterThan(0);
  }, 30_000);

  it("a term paid above its total", async () => {
    const child = await admit("over");
    await p.pay(child, 5000);
    expect((await listed(child, DAY)).terms[0]!.state).toBe("Overpaid");
    await same(child, DAY);
  }, 30_000);

  it("a withdrawal dated ahead: the month's figure until the day has passed, then the whole balance", async () => {
    const child = await admit("ahead");
    await p.withdraw(child, "2027-11-30");
    const whole = await leftBalance(child.enrolmentId);
    await same(child, "2027-05-10");
    expect((await owed(child, "2027-05-10")).toMonth).toBeLessThan(whole);
    await same(child, "2027-11-30");
    expect(await owed(child, "2027-12-05")).toMatchObject({ pending: whole, toMonth: whole });
  }, 30_000);

  it("a withdrawal dated ahead still says that the child was away, until the day has passed", async () => {
    const child = await admit("ahead-away");
    const own = { enrolmentId: child.enrolmentId, institutionId: child.at, academicYearId: YEAR, recordedBy: OFFICER };
    await withActor(SUPER, "test", (tx) => tx.insert(studentAbsence).values({ ...own, day: "2027-11-30" }));
    await p.withdraw(child, "2027-11-30");
    const [card] = (await familyHome({ familyId: child.familyId, name: null }, "2027-11-30")).cards;
    expect(card).toMatchObject({ away: true, leftOn: null });
    const [after] = (await familyHome({ familyId: child.familyId, name: null }, "2027-12-01")).cards;
    expect(after).toMatchObject({ away: false, leftOn: "2027-11-30" });
  }, 30_000);
});

// gap 15: these tests set no Nomod key
describe("where paying online is not open", () => {
  it("Fees and Home offer no payment, and a fee account makes no link", async () => {
    signedIn.family = { ...family, userId: OFFICER, email };
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${DAY}T08:00:00Z`) });
    try {
      const home = renderToStaticMarkup(
        createElement("div", null, await HomePage({ searchParams: Promise.resolve({}) })),
      );
      expect(home).toContain("See the fees to pay");
      expect(home).not.toContain("Pay now");
      const fees = renderToStaticMarkup(await FeesPage({ searchParams: Promise.resolve({}) }));
      expect(fees).toContain("Pending now");
      expect(fees).not.toContain("pay-choice");
    } finally {
      vi.useRealTimers();
    }
    expect(await paysOnline([RLC, RZG])).toEqual(new Set());
    expect(await payLinkFor(RLC, aisha.enrolmentId, DAY)).toBeNull(); // no button on the fee account
    const officer = authUserFor(OFFICER, "admission_officer", RLC);
    expect(await createPayLink(officer, { enrolmentId: aisha.enrolmentId, what: "all" })).toEqual({ ok: false, code: "off" }); // prettier-ignore
  });
});
