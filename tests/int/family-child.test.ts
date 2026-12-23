import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { childPage } from "@/lib/db/family/child";
import { familyRequest, reportCard, student, studentAbsence, studentRemark } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { askChange } from "@/lib/workflows/family/requests";
import { SUPER } from "./books";
import { code, OFFICER, OLD_YEAR, RLC, YEAR } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 4 task 4.3: what a child's page reads, and what it leaves out.
const TAG = `s4kid-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
let aisha: Child;
let bilal: Child;
let login: string;

const email = `kid.${TAG}@example.com`.toLowerCase();

beforeAll(async () => {
  aisha = await p.admit(email);
  bilal = await p.admit(email, { dob: "2016-06-06" });
  await p.allocate(aisha, "Noor Example");
  login = await p.signIn(aisha.familyId);
  const own = { enrolmentId: aisha.enrolmentId, institutionId: RLC, academicYearId: YEAR };
  await withActor(SUPER, "test", async (tx) => {
    await tx.update(student).set({ healthAllergies: "Peanuts" }).where(eq(student.id, aisha.studentId));
    await tx.insert(studentRemark).values([
      { ...own, kind: "appreciation", text: "Read a whole story", addedBy: OFFICER },
      { ...own, kind: "remark", text: "Removed one", addedBy: OFFICER, removedAt: new Date(), removedBy: OFFICER },
    ]);
    await tx.insert(reportCard).values([
      { ...own, term: 1, path: `${RLC}/${crypto.randomUUID()}.pdf`, fileName: "old.pdf", uploadedBy: OFFICER, replacedAt: new Date(), replacedBy: OFFICER }, // prettier-ignore
      { ...own, term: 1, path: `${RLC}/${crypto.randomUUID()}.pdf`, fileName: "new.pdf", uploadedBy: OFFICER },
    ]);
    await tx.insert(studentAbsence).values([
      { ...own, day: DAY, recordedBy: OFFICER },
      { ...own, day: "2027-10-22", halfDay: true, recordedBy: OFFICER },
    ]);
  });
}, 60_000);
afterAll(async () => await p.cleanup());

const card = (enrolmentId: string, fileName: string) =>
  withActor(
    SUPER,
    "test",
    (tx) =>
    tx.insert(reportCard).values({ enrolmentId, institutionId: RLC, academicYearId: OLD_YEAR, term: 3, path: `${RLC}/${crypto.randomUUID()}.pdf`, fileName, uploadedBy: OFFICER }), // prettier-ignore
  );

const page = async (child: Child, day = DAY) => (await childPage(child, child.enrolmentId, day))!;

describe("a child's page", () => {
  it("shows the school's part, the remarks and report cards that stand, the documents and the contacts", async () => {
    const got = await page(aisha);
    expect(got.school).toEqual({ teachers: { classTeacher: "Noor Example", acting: null }, away: 1.5, bus: null });
    expect(got.remarks.map((r) => r.text)).toEqual(["Read a whole story"]);
    expect(got.reportCards.map((c) => c.fileName)).toEqual(["new.pdf"]);
    expect(got.documents.map((d) => d.label)).toEqual(["Admission letter", "ID card", "OT card"]);
    expect(got.health.allergies).toBe("Peanuts");
    expect(got.father).toMatchObject({ name: "Fictional Father", mobile: "+971500000101" });
    expect(got.home).toBe("Baniyas, Villa 1");
    expect(got).toMatchObject({ leftOn: null, owed: null, canAsk: true, timetable: null });
  });

  it("carries nothing of another reader's", async () => {
    const got = await page(aisha);
    const said = JSON.stringify(got);
    for (const word of ["Removed one", "old.pdf", OFFICER, "emirates", "passport", "amount", "feePlan"])
      expect(said.toLowerCase()).not.toContain(word.toLowerCase());
  });

  it("has a card only once there is a division, and no document that does not exist", async () => {
    const got = await page(bilal);
    expect(got.documents.map((d) => d.label)).toEqual(["Admission letter"]);
    expect(got.school).toMatchObject({ teachers: null, away: 0, bus: null });
  });

  it("lists what was asked: the family's contacts on every child, health on its own, newest first", async () => {
    const ask = (about: "contacts" | "health", text: string, child = aisha) =>
      askChange(login, { familyId: aisha.familyId, about, ask: text, studentId: child.studentId });
    expect(code(await ask("health", "Aisha's peanuts"))).toBe("ok");
    expect(code(await ask("contacts", "New number"))).toBe("ok");
    expect(code(await ask("health", "Bilal's glasses", bilal))).toBe("ok");
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(familyRequest)
        .set({ outcome: "declined", answerReason: "Bring a note", answeredBy: OFFICER, answeredAt: new Date() })
        .where(eq(familyRequest.ask, "Aisha's peanuts")),
    );
    const got = await page(aisha);
    expect(got.requests.map((r) => r.ask)).toEqual(["New number", "Aisha's peanuts"]);
    expect(got.requests[1]).toMatchObject({ outcome: "declined", reason: "Bring a note" });
    expect((await page(bilal)).requests.map((r) => r.ask)).toEqual(["Bilal's glasses", "New number"]);
  });

  it("reads the report cards of every year here, and names the year once there are two", async () => {
    expect((await page(aisha)).reportCards.map((c) => c.year)).toEqual([null]);
    await card(await p.yearBefore(aisha), "last.pdf");
    expect((await page(aisha)).reportCards.map((c) => [c.fileName, c.year])).toEqual([
      ["new.pdf", "2027–2028"],
      ["last.pdf", "2025–2026"],
    ]);
    // a child who has left: the newest year has none, the one before still shows
    await card(await p.yearBefore(bilal), "bilal.pdf");
    await p.withdraw(bilal, "2027-05-01");
    const left = await page(bilal);
    expect(left.leftOn).toBe("2027-05-01");
    expect(left.reportCards.map((c) => c.fileName)).toEqual(["bilal.pdf"]);
  }, 30_000);
});
