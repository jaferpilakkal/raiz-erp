import "./setup";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { staffMember } from "@/lib/db/schema";

// The real server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const masters = await import("@/lib/actions/masters");

const RLC = "22222222-2222-4222-8222-222222222222";
const TAG = `m7act-${Date.now()}`;
const as = (role: SessionUser["role"], ...institutionIds: string[]): SessionUser => ({
  id: role === "super_admin" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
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

describe("staff members are a master: super admin only", () => {
  it("refuses a coordinator, even of that institution", async () => {
    session.user = as("academic_coordinator", RLC);
    const r = await masters.saveStaffMembersAction(RLC, fd({ "newMember.name": `${TAG} Teacher` }));
    expect(r.ok).toBe(false);
    expect(
      await db()
        .select()
        .from(staffMember)
        .where(eq(staffMember.fullName, `${TAG} Teacher`)),
    ).toEqual([]);
  });
});
