import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { changeLog, staffAccess, userProfile } from "@/lib/db/schema";
import { createStaffWithLink, inviteStaff } from "@/lib/workflows/inviteStaff";
import { RLC, RZG } from "./forms";
import { authUserFor } from "./users";

// First staff accounts without email (docs/runbooks/go-live.md B10): the Auth user and its link come from the admin
// API's generateLink (no mail), the profile and institutions are written in one audited transaction with no actor.
// CI has no real service key, so the admin API is a stand-in that writes auth.users directly; the real invite link
// (generateLink -> /auth/confirm -> /set-password -> sign-in) is proved by tests/e2e/passwords.spec.ts.
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    auth: {
      admin: {
        generateLink: async ({ email }: { email: string }) => {
          const taken = await db().execute(sql`select 1 from auth.users where email = ${email}`);
          if (taken.length) return { data: { user: null, properties: null }, error: { message: "already registered" } };
          const [u] = await db().execute<{ id: string }>(
            sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated') returning id`,
          );
          return { data: { user: { id: u.id }, properties: { hashed_token: `token-${u.id}` } }, error: null };
        },
        // the screen 10 invite (it sends mail; here it only creates the user)
        inviteUserByEmail: async (email: string) => {
          const [u] = await db().execute<{ id: string }>(
            sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated') returning id`,
          );
          return { data: { user: { id: u.id } }, error: null };
        },
        deleteUser: async (id: string) => {
          await db().execute(sql`delete from auth.users where id = ${id}`);
          return { error: null };
        },
      },
    },
  }),
}));

const RUN = Date.now();
const email = (who: string) => `${who}-${RUN}@example.test`;
const made: string[] = [];
const authUser = async (e: string) => db().execute(sql`select id from auth.users where email = ${e}`);

afterAll(async () => {
  // the profile and its institutions go with the Auth user (ON DELETE CASCADE); the audit copies stay, as always
  if (made.length) await db().execute(sql`delete from auth.users where id in ${made}`);
});

describe("inviteStaff (screen 10), which shares the profile step", () => {
  it("still records the signed-in actor and the reason 'invite'", async () => {
    const actor = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // any id: the audit column has no foreign key
    const r = await inviteStaff(authUserFor(actor, "super_admin"), {
      email: email("invited"),
      fullName: "Fictional Invited Officer",
      superAdmin: false,
      grants: [{ institutionId: RZG, role: "admission_officer" }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    made.push(r.data.userId);
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.rowId, r.data.userId), eq(changeLog.tableName, "user_profile")));
    expect(log).toMatchObject({ tableName: "user_profile", action: "insert", actorUserId: actor, reason: "invite" });
    const access = await db().select().from(staffAccess).where(eq(staffAccess.userId, r.data.userId));
    expect(access.map((a) => a.institutionId)).toEqual([RZG]);
  });
});

describe("createStaffWithLink", () => {
  it("creates a super admin with a one-time token, no institutions, and an audit row with no actor", async () => {
    const r = await createStaffWithLink({
      email: email("super"),
      fullName: "Fictional Super Admin",
      role: "super_admin",
      institutionIds: [RZG], // a super admin sees every institution: none is stored
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    made.push(r.data.userId);
    expect(r.data.tokenHash).toBe(`token-${r.data.userId}`);

    const [p] = await db().select().from(userProfile).where(eq(userProfile.userId, r.data.userId));
    expect(p).toMatchObject({ fullName: "Fictional Super Admin", role: "super_admin", isActive: true });
    expect(await db().select().from(staffAccess).where(eq(staffAccess.userId, r.data.userId))).toEqual([]);

    const [log] = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.rowId, r.data.userId), eq(changeLog.tableName, "user_profile")));
    expect(log).toMatchObject({ tableName: "user_profile", action: "insert", actorUserId: null, reason: "bootstrap" });
  });

  it("gives an officer and a coordinator exactly the institutions asked for", async () => {
    const officer = await createStaffWithLink({
      email: email("officer"),
      fullName: "Fictional Officer",
      role: "admission_officer",
      institutionIds: [RZG, RLC],
    });
    const coordinator = await createStaffWithLink({
      email: email("coordinator"),
      fullName: "Fictional Coordinator",
      role: "academic_coordinator",
      institutionIds: [RLC],
    });
    expect(officer.ok && coordinator.ok).toBe(true);
    if (!officer.ok || !coordinator.ok) return;
    made.push(officer.data.userId, coordinator.data.userId);
    const access = async (id: string) =>
      (await db().select().from(staffAccess).where(eq(staffAccess.userId, id))).map((a) => a.institutionId).sort();
    expect(await access(officer.data.userId)).toEqual([RZG, RLC].sort());
    expect(await access(coordinator.data.userId)).toEqual([RLC]);
  });

  it("refuses an email that already has an Auth user and changes nothing", async () => {
    const input = {
      email: email("twice"),
      fullName: "Fictional Twice",
      role: "super_admin" as const,
      institutionIds: [],
    };
    const first = await createStaffWithLink(input);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    made.push(first.data.userId);
    const second = await createStaffWithLink(input);
    expect(second).toMatchObject({ ok: false, error: { code: "invite_failed" } });
    expect(await authUser(input.email)).toHaveLength(1);
    expect(
      await db()
        .select()
        .from(userProfile)
        .where(inArray(userProfile.userId, [first.data.userId])),
    ).toHaveLength(1);
  });

  it("removes the new Auth user when the profile cannot be saved, so the same command can run again", async () => {
    const e = email("rollback");
    const r = await createStaffWithLink({
      email: e,
      fullName: "Fictional Rollback",
      role: "admission_officer",
      institutionIds: ["99999999-9999-4999-8999-999999999999"], // no such institution: the foreign key refuses it
    });
    expect(r).toMatchObject({ ok: false, error: { code: "invite_failed" } });
    expect(await authUser(e)).toEqual([]);
    const again = await createStaffWithLink({
      email: e,
      fullName: "Fictional Rollback",
      role: "admission_officer",
      institutionIds: [RZG],
    });
    expect(again.ok).toBe(true);
    if (again.ok) made.push(again.data.userId);
  });
});
