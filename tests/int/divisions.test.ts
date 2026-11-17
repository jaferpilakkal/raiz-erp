import "./setup";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { division, enrolment, grade, staffMember } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { pgError } from "@/lib/workflows/form";
import { fixtures, gradeId, OFFICER, RLC, RZG, YEAR } from "./forms";

const TAG = `m7div-${Date.now()}`;
const PREV_YEAR = "33333333-3333-4333-8333-333333333332";
const f = fixtures(TAG);
const divisions: string[] = [];
const staff: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the divisions
  if (divisions.length) await db().delete(division).where(inArray(division.id, divisions));
  if (staff.length) await db().delete(staffMember).where(inArray(staffMember.id, staff));
});

/** The constraint a write breaks, or "" when it succeeds. */
const broken = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return pgError(e).constraint;
  }
};

/** A division made directly (the workflow has its own tests), tracked for clean-up. */
async function newDivision(over: { institutionId?: string; yearId?: string; grade?: string; capacity?: number } = {}) {
  const g = await gradeId(over.grade ?? "GRADE-7");
  const [{ programId }] = await db().select({ programId: grade.programId }).from(grade).where(eq(grade.id, g));
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: over.institutionId ?? RLC,
      academicYearId: over.yearId ?? YEAR,
      programId,
      gradeId: g,
      name: `${TAG}-${divisions.length}`,
      capacity: over.capacity ?? 25,
    })
    .returning();
  divisions.push(d.id);
  return d;
}

/** A form submitted, confirmed and approved: its enrolment is Approved and has no division yet. */
async function approvedEnrolment(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return e;
}

describe("enrolment → division (data-model §5.4)", () => {
  it("a student sits only in a division of their own institution, year and grade", async () => {
    const e = await approvedEnrolment();
    expect(e.divisionId).toBeNull();
    const set = (d: string) => broken(db().update(enrolment).set({ divisionId: d }).where(eq(enrolment.id, e.id)));
    expect(await set((await newDivision({ grade: "GRADE-8" })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision({ institutionId: RZG, grade: "KG-1" })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision({ yearId: PREV_YEAR })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision()).id)).toBe("");
  });
});
