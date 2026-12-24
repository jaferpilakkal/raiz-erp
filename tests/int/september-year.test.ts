import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { collectionList, studentFees } from "@/lib/db/collection";
import { suggestAdmissionNo } from "@/lib/db/review";
import { enrolment, feePlan, feePlanLine, feeType, feeTypeAmount, transportRate, tuitionRate } from "@/lib/db/schema";
import { termStatement } from "@/lib/db/statement";
import { withActor } from "@/lib/db/with-actor";
import { collectInput } from "@/lib/validators/collection";
import { approveApplication } from "@/lib/workflows/approve";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { copyFees } from "@/lib/workflows/masters";
import { confirmApplication } from "@/lib/workflows/review";
import { changeStatus } from "@/lib/workflows/students";
import { septemberYear } from "@/tests/factories";
import { ADMIN, cleanBooks, pupil, SUPER, testBooks, yearAt } from "./books";
import { code, fixtures, RLC, row, view } from "./forms";

// Plan stage 1, tasks 3.2 and 3.3 (A2, ADR-050): every date a fee has comes from the year's own pattern. A made-up
// institution whose year runs from September to June, billed all ten months, terms from September, January and April.
const f = fixtures(`sept-${Date.now()}`);
let place = "";
let year = "";

beforeAll(async () => {
  place = (await testBooks("SEP", null)).id;
  year = await yearAt(place, { ...septemberYear, endDate: "2028-06-30", openOnForm: true });
  await withActor(SUPER, "test", (tx) =>
    tx.execute(sql`update institution set receipt_no_format = short_code || '-T{T}-{N}' where id = ${place}`),
  );
}, 60_000);

afterAll(async () => {
  await f.cleanup();
  await withActor(SUPER, "cleanup", async (tx) => {
    const types = tx.select({ id: feeType.id }).from(feeType).where(eq(feeType.institutionId, place));
    await tx.delete(feeTypeAmount).where(inArray(feeTypeAmount.feeTypeId, types));
    for (const t of [feeType, tuitionRate, transportRate]) await tx.delete(t).where(eq(t.institutionId, place));
  });
  await cleanBooks([place]);
});

/** 9,000 of tuition: 675 a month to December (2,700), 1,200 to March (3,600), 900 to June (2,700). */
const listed = async (id: string, today: string, month?: string) =>
  (await collectionList(ADMIN, { yearIds: [year], month }, today)).rows.find((r) => r.id === id)!;

describe("a year from September to June", () => {
  it("the fee list: terms fall due from September, January and April, and the Month picker reads its own months", async () => {
    const id = await pupil(place, undefined, year);
    const states = async (today: string) => {
      const r = await listed(id, today);
      return [r.pending, ...r.terms.map((t) => t.state)];
    };
    expect(await states("2027-12-31")).toEqual([2700, "Unpaid", "Not due", "Not due"]);
    expect(await states("2028-01-01")).toEqual([6300, "Unpaid", "Unpaid", "Not due"]);
    expect(await states("2028-04-01")).toEqual([9000, "Unpaid", "Unpaid", "Unpaid"]);
    const owed = [];
    for (const month of ["2027-09", "2027-12", "2028-01", "2028-06"])
      owed.push((await listed(id, "2027-11-15", month)).pending);
    expect(owed).toEqual([675, 2700, 3900, 9000]);
  });

  it("the statement of Term 2 is January to March, and a receipt of January carries that term in its number", async () => {
    const id = await pupil(place, undefined, year);
    expect(await termStatement(ADMIN, id, 2, "2028-01-10")).toMatchObject({
      dueFrom: "2028-01-01",
      lines: [{ label: "Tuition fee (Jan–Mar)", value: "3,600" }],
      total: 3600,
    });
    const cash = { enrolmentId: id, amount: 2700, mode: "cash", reference: "", receivedOn: "2028-01-10" };
    const r = await collectPayment(
      ADMIN,
      collectInput.parse(cash),
      "2028-01-10",
      new Date("2028-01-10T10:00:00+04:00"),
    );
    expect(r).toMatchObject({ ok: true, receiptNo: expect.stringContaining("-T2-"), split: [2700, 0, 0] });
  });

  it("one who leaves in February owes nothing from March on", async () => {
    const id = await pupil(place, undefined, year);
    const [{ version }] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    const left = { id, version, status: "withdrawn" as const, effectiveDate: "2028-02-10", reason: "Moved away" };
    expect(await changeStatus(SUPER, left)).toEqual({ ok: true, certificate: id });
    const fees = (await studentFees(ADMIN, id, "2028-02-10"))!;
    expect(fees.terms.map((t) => t.total)).toEqual([2700, 2400, 0]);
    expect(fees.lines[0]!.figures).toEqual([675, 675, 675, 675, 1200, 1200, null, null, null, null]);
  });

  it("fees copied from an April year bill its months; one who joins in February pays from February, Term 2 on", async () => {
    const copied = { fromInstitutionId: RLC, toInstitutionId: place, academicYearId: year };
    expect(await copyFees(SUPER, copied)).toMatchObject({ ok: true }); // without the grades it has not
    const id = await f.submit({ institutionId: place, academicYearId: year });
    const a = await row(id);
    expect(a.academicYearId).toBe(year);
    const confirmed = {
      version: a.version,
      gradeId: a.gradeId,
      admissionType: a.admissionType,
      admissionNo: (await suggestAdmissionNo(year, place))!,
      admissionDate: "2028-02-05",
    };
    expect(code(await confirmApplication(SUPER, id, confirmed, "confirm"))).toBe("ok");
    // Grade 7 new: tuition 6,800 in terms of 2,040, 2,720 and 2,040; Term 2 is 907, 907 and 906, from February 1,813
    const seen = (await view(id)).result!;
    expect(seen.tuition.terms).toEqual([2040, 2720, 2040]);
    expect(code(await approveApplication(SUPER, id))).toBe("ok");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const [plan] = await db().select().from(feePlan).where(eq(feePlan.id, e.feePlanId));
    expect(plan).toMatchObject({ monthsFrom: "2027-09-01", termMonths: septemberYear.termMonths });
    const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
    for (const l of lines)
      if (l.chargeBasis === "one_time") expect(l.term).toBe(2);
      else expect(l.monthMask).toBe(0b1111100000); // February to June
    const printed = Object.fromEntries(seen.letter.map((l) => [l.label, l.value]));
    expect(printed).toMatchObject({ "Term 1 fee": "0", "Term 2 fee": "1,813", "Term 3 fee": "2,040" });
  });
});
