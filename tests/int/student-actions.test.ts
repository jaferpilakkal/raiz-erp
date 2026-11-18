import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { enrolment } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { fixtures, OFFICER, RLC, RZG } from "./forms";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const actions = await import("@/lib/actions/students");

const TAG = `m9act-${Date.now()}`;
const as = (role: SessionUser["role"], ...institutionIds: string[]): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : OFFICER,
  role,
  isActive: true,
  institutionIds,
  fullName: "Test",
  email: null,
});
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

const f = fixtures(TAG);
afterAll(() => f.cleanup());
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];
async function approved() {
  const id = await f.submit();
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
}

describe("changeStatusAction: validate → authorize → changeStatus", () => {
  it("refuses a coordinator and another centre's officer as if the student did not exist; the admin may", async () => {
    const e = await approved();
    const form = () =>
      fd({ id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01", reason: "Moved" });
    for (const user of [as("academic_coordinator", RLC), as("admission_officer", RZG)]) {
      session.user = user;
      expect(await actions.changeStatusAction(undefined, form())).toMatchObject({
        ok: false,
        error: { code: "not_found" },
      });
    }
    expect((await enrolmentRow(e.id)).status).toBe("approved");
    session.user = as("super_admin");
    expect(await actions.changeStatusAction(undefined, form())).toEqual({ ok: true });
    expect((await enrolmentRow(e.id)).status).toBe("withdrawn");
  });

  it("needs a reason for Withdrawn and a date; never offers Enrolled; a malformed id is not found", async () => {
    const e = await approved();
    session.user = as("admission_officer", RLC);
    const base = { id: e.id, version: String(e.version), status: "withdrawn", effectiveDate: "2027-02-01" };
    expect(await actions.changeStatusAction(undefined, fd({ ...base, reason: "  " }))).toMatchObject({
      ok: false,
      error: { code: "invalid", fields: { reason: "Write the reason for the withdrawal" } },
    });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, effectiveDate: "", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid", fields: { effectiveDate: "Enter a valid date" } } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, status: "enrolled", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect(
      await actions.changeStatusAction(undefined, fd({ ...base, id: "not-a-uuid", reason: "Moved" })),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "approved", version: e.version });
  });
});
