import "./setup";
import { rolesFor } from "./users";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { db } from "@/lib/db/client";
import { suggestAdmissionNo } from "@/lib/db/review";
import { document, enrolment, feePlan, feePlanLine, feeType, feeTypeAmount } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { feeLinesInput } from "@/lib/validators/collection";
import { discountInput, feesInput } from "@/lib/validators/fees";
import { approveApplication } from "@/lib/workflows/approve";
import { correctApplication } from "@/lib/workflows/correct";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { saveFees, saveOfficerDiscount } from "@/lib/workflows/fees";
import { confirmApplication } from "@/lib/workflows/review";
import { code, fixtures, gradeId, OFFICER, RLC, row, view, YEAR } from "./forms";
import { ten } from "@/tests/factories";

// M11 task 5: a form's admission date moves its ticks and one-time term; screen 6, approval, the letter and a
// correction after approval all agree (plan M11 decisions 3, 4 and 7). The year starts on 2027-04-01.
const f = fixtures(`m11join-${Date.now()}`);
const testFeeTypes: string[] = [];
afterAll(async () => {
  await f.cleanup();
  if (testFeeTypes.length) {
    await db().delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, testFeeTypes));
    await db().delete(feeType).where(inArray(feeType.id, testFeeTypes));
  }
});

const COLLECTOR: AuthUser = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const OCTOBER = "2027-10-05"; // joins in October: April, May, June and September unticked, one-time fees in Term 2

/** A GRADE-7 form confirmed with `date` as its admission date. */
async function confirmedOn(date: string) {
  const id = await f.submit();
  const a = await row(id);
  const r = await confirmApplication(
    OFFICER,
    id,
    {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionNo: (await suggestAdmissionNo(YEAR, RLC))!,
      admissionDate: date,
    },
    "confirm",
  );
  if (!r.ok) throw new Error(r.error.message);
  return id;
}
/** Approve the way screen 6's button does: posting the page's version and fingerprint. */
async function approveAsPosted(id: string) {
  const v = await view(id);
  return approveApplication(OFFICER, id, { seen: { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) } });
}
const storedLines = async (id: string) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return db()
    .select()
    .from(feePlanLine)
    .where(eq(feePlanLine.feePlanId, e.feePlanId))
    .orderBy(asc(feePlanLine.sortOrder));
};
const letter = async (id: string) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  const docs = await db()
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, e.id), eq(document.kind, "admission_letter")))
    .orderBy(asc(document.version));
  return docs.map((d) => (d.snapshot as LetterSnapshot).fees);
};

describe("approval of a mid-year joiner (M11 task 5)", () => {
  it("an October joiner is stored with its months unticked and its one-time fees in Term 2; letter v1 prints them", async () => {
    const id = await confirmedOn(OCTOBER);
    const seen = (await view(id)).result!;
    expect(code(await approveAsPosted(id))).toBe("ok"); // approval accepts the fingerprint its own page computed

    const lines = await storedLines(id);
    for (const l of lines) {
      if (l.chargeBasis === "one_time") expect(l.term).toBe(2);
      else expect([l.term, l.monthMask]).toEqual([null, ten(1008)]);
    }
    expect(lines.some((l) => l.chargeBasis === "one_time")).toBe(true);

    const [v1] = await letter(id);
    const printed = Object.fromEntries(v1.map((l) => [l.label, l.value]));
    expect(printed["Term 1 fee"]).toBe("0");
    expect(v1).toEqual(seen.letter); // the letter prints what screen 6 showed
    // GRADE-7 new: tuition 6,800 = 2,040 · 2,720 · 2,040; Term 2 is 680 a month, Oct–Dec ticked = 2,040, Term 3 = 2,040,
    // tuition 4,080; one-time 200 + 600 + 350 = 1,150; year 5,230
    expect(printed).toMatchObject({
      "Term 1 fee": "0",
      "Term 2 fee": "2,040",
      "Term 3 fee": "2,040",
      "Total tuition fee": "4,080",
      "Total fee": "5,230",
    });
    const full = (await view(await f.submit())).result!; // no date yet: the whole year
    expect(seen.totals.year).toBeLessThan(full.totals.year);
  });

  it("a form dated on the first day of the year approves as before: all ticked, one-time fees in Term 1", async () => {
    const id = await confirmedOn("2027-04-01");
    expect(code(await approveAsPosted(id))).toBe("ok");
    for (const l of await storedLines(id))
      if (l.chargeBasis === "one_time") expect(l.term).toBe(1);
      else expect([l.term, l.monthMask]).toEqual([null, ten(1023)]);
    const [v1] = await letter(id);
    // GRADE-7 new, no discount: tuition 6,800 in 30/40/30 = 2,040 · 2,720 · 2,040; one-time 200 + 600 + 350 = 1,150; year 7,950
    const printed = Object.fromEntries(v1.map((l) => [l.label, l.value]));
    expect(printed).toMatchObject({
      "Term 1 fee": "2,040",
      "Term 2 fee": "2,720",
      "Term 3 fee": "2,040",
      "Total tuition fee": "6,800",
      "Total fee": "7,950",
    });
    // and the same lines as a form with no date yet, which is priced the way it was before M11
    expect(v1).toEqual((await view(await f.submit())).result!.letter);
  });

  it("a one-time fee added, and a standard one-time fee's amount changed, both save before approval; Term 2 shows", async () => {
    const id = await confirmedOn(OCTOBER);
    let v = await view(id);
    const registration = v.lines.find((l) => l.label === "Registration fee")!;
    const shown = Object.fromEntries(v.lines.map((l) => [l.key, String(l.amount)]));
    const amount = { ...shown, [registration.key]: "300" };
    const version = String(v.plan?.version ?? 0);
    expect(code(await saveFees(OFFICER, id, feesInput.parse({ version, amount, shown })))).toBe("ok");
    v = await view(id);
    const add = { version: String(v.plan!.version), addType: "one_off", addLabel: "School trip", addAmount: "150" };
    expect(code(await saveFees(OFFICER, id, feesInput.parse(add)))).toBe("ok");

    v = await view(id);
    const byLabel = (label: string) => v.result!.lines.find((l) => l.label === label)!;
    expect(byLabel("Registration fee")).toMatchObject({ amount: 300, term: 2 });
    expect(byLabel("School trip")).toMatchObject({ amount: 150, term: 2 });
    expect(code(await approveAsPosted(id))).toBe("ok");
    const lines = await storedLines(id);
    expect(lines.filter((l) => l.chargeBasis === "one_time").every((l) => l.term === 2)).toBe(true);
  });

  it("a fee added behind the switch after approval takes the October ticks and term, not the placeholder", async () => {
    const id = await confirmedOn(OCTOBER);
    expect(code(await approveAsPosted(id))).toBe("ok");
    for (const [addLabel, addBasis] of [
      ["Late trip", "one_time"],
      ["Clubs", "monthly"],
    ] as const) {
      const e = (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
      const [{ version }] = await db()
        .select({ version: feePlan.version })
        .from(feePlan)
        .where(eq(feePlan.id, e.feePlanId));
      const add = { type: "particular", label: addLabel, basis: addBasis, amount: 100 };
      // F2's add takes the term and ticks from the day it is saved: an October day here
      const saved = await saveFeeLines(COLLECTOR, feeLinesInput.parse({ enrolmentId: e.id, version, add }), OCTOBER);
      expect(saved).toMatchObject({ ok: true });
    }
    const lines = await storedLines(id);
    expect(lines.find((l) => l.label === "Late trip")).toMatchObject({ term: 2 });
    expect(lines.find((l) => l.label === "Clubs")).toMatchObject({ term: null, monthMask: ten(1008) });
  });

  it("a grade corrected after approval keeps the October ticks", async () => {
    const id = await confirmedOn(OCTOBER);
    expect(code(await approveAsPosted(id))).toBe("ok");
    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: OCTOBER,
    };
    const first = await correctApplication(OFFICER, id, { ...input, seen: null });
    expect(code(first)).toBe("check_fees");
    const fees = (first as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen: fees }))).toBe("ok");
    const lines = await storedLines(id);
    for (const l of lines)
      if (l.chargeBasis === "one_time") expect(l.term).toBe(2);
      else expect([l.term, l.monthMask]).toEqual([null, ten(1008)]);
    expect((await row(id)).gradeId).toBe(input.gradeId);
  });

  it("a selected one-time fee type added before approval saves, and is stored in Term 2 for an October joiner", async () => {
    const g7 = await gradeId("GRADE-7");
    const [trip] = await withActor(OFFICER, "test", (tx) =>
      tx
        .insert(feeType)
        .values({
          institutionId: RLC,
          academicYearId: YEAR,
          name: `Trip ${f.forms.length}-${Date.now()}`,
          chargeBasis: "one_time",
          term: 1,
          appliesTo: "selected",
          sortOrder: 9,
        })
        .returning(),
    );
    testFeeTypes.push(trip.id);
    await withActor(OFFICER, "test", (tx) =>
      tx.insert(feeTypeAmount).values({ feeTypeId: trip.id, gradeId: g7, amount: 120 }),
    );
    const id = await confirmedOn(OCTOBER);
    let v = await view(id);
    expect(v.addable.map((t) => t.key)).toEqual([trip.id]);
    const add = { version: String(v.plan?.version ?? 0), addType: trip.id };
    expect(code(await saveFees(OFFICER, id, feesInput.parse(add)))).toBe("ok");
    v = await view(id);
    expect(v.result!.lines.find((l) => l.key === trip.id)).toMatchObject({ amount: 120, term: 2 });
    expect(code(await approveAsPosted(id))).toBe("ok");
    const stored = (await storedLines(id)).find((l) => l.feeTypeId === trip.id)!;
    expect(stored.term).toBe(2);
  });

  it("a date changed after screen 6 was shown makes approval with the old fingerprint stale", async () => {
    const id = await confirmedOn(OCTOBER);
    const v = await view(id);
    const seen = { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) };
    const a = await row(id);
    const moved = await confirmApplication(
      OFFICER,
      id,
      {
        version: a.version,
        gradeId: a.gradeId,
        admissionType: a.admissionType,
        admissionNo: a.admissionNo!,
        admissionDate: "2028-01-12",
      },
      "unlock",
    );
    expect(code(moved)).toBe("ok");
    expect(code(await approveApplication(OFFICER, id, { seen }))).toBe("stale");
    expect((await row(id)).status).not.toBe("approved");
    expect(code(await approveAsPosted(id))).toBe("ok"); // the reloaded page's fingerprint is accepted
  });

  it("a date-only correction after approval moves the join: October and November unticked, every other tick and term kept (M13 decision 11)", async () => {
    const id = await confirmedOn(OCTOBER);
    expect(code(await approveAsPosted(id))).toBe("ok");
    const ticks = async () => (await storedLines(id)).map((l) => [l.chargeBasis, l.monthMask, l.term] as const); // a correction writes new rows
    const before = await ticks();
    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionDate: "2027-12-01",
    };
    const preview = await correctApplication(OFFICER, id, { ...input, seen: null });
    expect(code(preview)).toBe("check_fees"); // the fees move, so the officer sees the new totals first
    const seen = (preview as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    expect((await row(id)).admissionDate).toBe("2027-12-01");
    const OCT_NOV = ten((1 << 4) | (1 << 5));
    expect(await ticks()).toEqual(
      before.map(([basis, mask, term]) =>
        basis === "one_time" ? [basis, mask, term] : [basis, mask & ~OCT_NOV, term],
      ),
    );
  });
  it("a date correction that moves no figure today still saves the moved months (a 100% discount, Codex on #68)", async () => {
    const id = await confirmedOn("2027-09-05");
    const v = await view(id);
    const d = discountInput.parse({
      version: String(v.plan?.version ?? 0),
      name: "Staff child",
      percent: "100",
      flat: "0",
    });
    expect(code(await saveOfficerDiscount(OFFICER, id, d))).toBe("ok");
    expect(code(await approveAsPosted(id))).toBe("ok");
    const tuitionMask = async () => (await storedLines(id)).find((l) => l.kind === "tuition")!.monthMask;
    expect(await tuitionMask()).toBe(ten(0b1111111000)); // September to March
    const a = await row(id);
    const r = await correctApplication(OFFICER, id, {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionDate: "2027-11-05",
      seen: null,
    });
    expect(code(r)).toBe("ok"); // tuition is 0 either way, so there is nothing to check
    expect(await tuitionMask()).toBe(ten(0b1111100000)); // November to March: September and October unticked
  });
});
