import "./setup";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { enrolment, student } from "@/lib/db/schema";
import { broken, OMAR } from "./forms";

/** The constraint `write` breaks, or "" when it succeeds; never committed either way. */
const brokenInRollback = (write: (tx: Tx) => Promise<unknown>) =>
  broken(
    db().transaction(async (tx) => {
      await write(tx);
      throw new Error("rolled back");
    }),
  );

describe("enrolment status columns (M9)", () => {
  it("needs a reason for Withdrawn and an effective date for Withdrawn and Completed", async () => {
    const [{ id: omar }] = await db().select({ id: student.id }).from(student).where(eq(student.admissionNo, OMAR));
    const set = (s: Partial<typeof enrolment.$inferInsert>) => (tx: Tx) =>
      tx.update(enrolment).set(s).where(eq(enrolment.studentId, omar));
    const day = "2026-11-18";
    expect(await brokenInRollback(set({ status: "withdrawn", statusEffectiveDate: day }))).toBe(
      "enrolment_withdrawn_reason",
    );
    expect(await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad" }))).toBe(
      "enrolment_status_dated",
    );
    expect(await brokenInRollback(set({ status: "completed" }))).toBe("enrolment_status_dated");
    expect(await brokenInRollback(set({ status: "completed", statusEffectiveDate: day }))).toBe("");
    expect(
      await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate: day })),
    ).toBe("");
  });
});
