import "./setup";
import { rolesFor } from "./users";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { division, enrolment, grade } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { fixtures } from "./forms";

// 13e.4: the bulk Allocate on /allocate is `allocateAction`; a student of another grade is refused and nothing moves.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const actions = await import("@/lib/actions/divisions");

const RLC = "22222222-2222-4222-8222-222222222222";
const TAG = `13e4-${Date.now()}`;
const coordinator: SessionUser = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  ...rolesFor("academic_coordinator", [RLC]),
  isActive: true,
  institutionIds: [RLC],
  fullName: "Test",
  email: null,
  employmentId: null,
};
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

const f = fixtures(TAG);
const created: string[] = [];
afterAll(async () => {
  await f.cleanup();
  if (created.length) await db().delete(division).where(inArray(division.id, created));
});

describe("allocateAction and another grade", () => {
  it("refuses a student of another grade than the division's, and nothing moves", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const approved = await approveApplication("dddddddd-dddd-4ddd-8ddd-dddddddddddd", id);
    if (!approved.ok) throw new Error(approved.error.message);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const grades = await db().select().from(grade);
    const other = grades.find((g) => g.id !== e.gradeId && g.institutionId === RLC);
    if (!other) throw new Error("no other grade");

    session.user = coordinator;
    await actions.createDivisionAction(RLC, other.id, undefined, fd({ name: `${TAG}-O`, capacity: "25" }));
    const [d] = await db()
      .select()
      .from(division)
      .where(eq(division.name, `${TAG}-O`));
    created.push(d.id);

    const r = await actions.allocateAction(undefined, fd({ divisionId: d.id, [`enrolment.${e.id}`]: "on" }));
    expect(r).toMatchObject({ ok: false, error: { code: "wrong_grade" } });
    const [after] = await db().select().from(enrolment).where(eq(enrolment.id, e.id));
    expect(after).toMatchObject({ status: "approved", divisionId: null });
  });
});
