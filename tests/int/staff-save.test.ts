import "./setup";
import { eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { changeLog, staffAccess, unlockEvent, userProfile } from "@/lib/db/schema";
import { saveStaffAccess } from "@/lib/workflows/masters";
import { RLC, RZG } from "./forms";
import { authUserFor } from "./users";

// Roles per institution, task 6 (docs/plans/roles.md decisions 5 and 6, ADR-040): every rule of a Staff screen save
// and of an invite, in the workflow, with the real actions for what a crafted request would reach.
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    auth: {
      admin: {
        inviteUserByEmail: async (email: string) => {
          // like Auth: an invited person who has not accepted yet comes back as they are, as if new
          const [had] = await db().execute<{ id: string }>(sql`select id from auth.users where email = ${email}`);
          if (had) return { data: { user: { id: had.id } }, error: null };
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
const { saveStaffAccessAction } = await import("@/lib/actions/masters");
const { inviteStaffAction } = await import("@/lib/actions/auth");
const { unlockAction } = await import("@/lib/actions/unlock");
const { inviteStaff } = await import("@/lib/workflows/inviteStaff");

const SUPER = authUserFor("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "super_admin");
const ADMIN_LC = authUserFor("ffffffff-ffff-4fff-8fff-ffffffffffff", "institution_admin", RLC);
const RUN = Date.now();
const made: string[] = [];

/** A fictional staff member with the given Super Admin flag and grants. */
async function person(label: string, opts: { superAdmin?: boolean; grants?: [string, Role][] } = {}) {
  const email = `${label}-${RUN}@example.test`;
  const [u] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated') returning id`,
  );
  made.push(u.id);
  await db()
    .insert(userProfile)
    .values({ userId: u.id, fullName: `Fictional ${label}`, role: opts.superAdmin ? "super_admin" : null });
  for (const [institutionId, role] of opts.grants ?? [])
    await db().insert(staffAccess).values({ userId: u.id, institutionId, role });
  return u.id;
}
const grantsOf = async (userId: string) =>
  (await db().select().from(staffAccess).where(eq(staffAccess.userId, userId)))
    .map((g) => `${g.institutionId === RZG ? "RZG" : "RLC"}:${g.role}`)
    .sort();
const roleOf = async (userId: string) =>
  (await db().select().from(userProfile).where(eq(userProfile.userId, userId)))[0]?.role ?? null;
const g = (institutionId: string, role: Role) => ({ institutionId, role: role as never });
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

let activeBefore: { userId: string; isActive: boolean }[];
let earlier: string[]; // unlock events already there: the only ones left after this file
beforeAll(async () => {
  earlier = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
  activeBefore = await db().select({ userId: userProfile.userId, isActive: userProfile.isActive }).from(userProfile);
});
afterAll(async () => {
  // unlock events are append-only (a trigger refuses deletes); this file's own fictional ones go, with triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlier));
  });
  // the profile and its institutions go with the Auth user (ON DELETE CASCADE); the audit copies stay
  if (made.length) await db().execute(sql`delete from auth.users where id in ${made}`);
  for (const p of activeBefore)
    await db().update(userProfile).set({ isActive: p.isActive }).where(eq(userProfile.userId, p.userId));
});

describe("a Super Admin gives roles per institution", () => {
  it("officer in one institution and accountant in the other, audited with the actor", async () => {
    const id = await person("two-roles", { grants: [[RZG, "admission_officer"]] });
    const before = (
      await db()
        .select({ n: sql<number>`coalesce(max(id), 0)` })
        .from(changeLog)
    )[0].n;
    const r = await saveStaffAccess(SUPER, {
      userId: id,
      superAdmin: false,
      grants: [g(RZG, "admission_officer"), g(RLC, "accountant")],
    });
    expect(r).toEqual({ ok: true });
    expect(await grantsOf(id)).toEqual(["RLC:accountant", "RZG:admission_officer"]);
    const logs = await db()
      .select()
      .from(changeLog)
      .where(sql`id > ${before}`);
    expect(logs.filter((l) => l.tableName === "staff_access")).toHaveLength(1);
    expect(logs.every((l) => l.actorUserId === SUPER.id)).toBe(true);
  });

  it("two roles at one institution, and a role taken off", async () => {
    const id = await person("both-roles");
    await saveStaffAccess(SUPER, {
      userId: id,
      superAdmin: false,
      grants: [g(RLC, "admission_officer"), g(RLC, "accountant")],
    });
    expect(await grantsOf(id)).toEqual(["RLC:accountant", "RLC:admission_officer"]);
    await saveStaffAccess(SUPER, { userId: id, superAdmin: false, grants: [g(RLC, "accountant")] });
    expect(await grantsOf(id)).toEqual(["RLC:accountant"]);
  });

  it("Super Admin sets the profile role and clears the grants; taking it off sets it back to null", async () => {
    const other = await person("other-super", { superAdmin: true });
    const id = await person("becomes-super", { grants: [[RZG, "accountant"]] });
    expect(await saveStaffAccess(SUPER, { userId: id, superAdmin: true, grants: [] })).toEqual({ ok: true });
    expect(await roleOf(id)).toBe("super_admin");
    expect(await grantsOf(id)).toEqual([]);
    expect(await saveStaffAccess(SUPER, { userId: id, superAdmin: false, grants: [g(RLC, "accountant")] })).toEqual({
      ok: true,
    });
    expect(await roleOf(id)).toBeNull();
    expect(await grantsOf(id)).toEqual(["RLC:accountant"]);
    expect(other).toBeTruthy();
  });

  it("refuses Admin of every institution, whoever asks", async () => {
    const id = await person("admin-all");
    const r = await saveStaffAccess(SUPER, {
      userId: id,
      superAdmin: false,
      grants: [g(RZG, "institution_admin"), g(RLC, "institution_admin")],
    });
    expect(r).toMatchObject({
      ok: false,
      error: { code: "admin_of_all", message: "Admin of every institution is a Super Admin" },
    });
    expect(await grantsOf(id)).toEqual([]);
  });

  it("refuses a save that leaves no role and no Super Admin", async () => {
    const id = await person("empty", { grants: [[RLC, "accountant"]] });
    expect(await saveStaffAccess(SUPER, { userId: id, superAdmin: false, grants: [] })).toMatchObject({
      ok: false,
      error: { code: "no_role" },
    });
    expect(await grantsOf(id)).toEqual(["RLC:accountant"]);
  });

  it("a Super Admin cannot take away their own Super Admin", async () => {
    expect(
      await saveStaffAccess(SUPER, { userId: SUPER.id, superAdmin: false, grants: [g(RLC, "accountant")] }),
    ).toMatchObject({
      ok: false,
      error: { code: "self_demotion" },
    });
    expect(await roleOf(SUPER.id)).toBe("super_admin");
  });

  it("never demotes the last active Super Admin", async () => {
    const target = await person("last-super", { superAdmin: true });
    // every other Super Admin is inactive: the target is the last active one
    await db()
      .update(userProfile)
      .set({ isActive: false })
      .where(sql`role = 'super_admin' and user_id <> ${target}`);
    const r = await saveStaffAccess(SUPER, { userId: target, superAdmin: false, grants: [g(RLC, "accountant")] });
    expect(r).toMatchObject({ ok: false, error: { code: "last_super_admin" } });
    expect(await roleOf(target)).toBe("super_admin");
    // with another active Super Admin the same save goes through
    await db().update(userProfile).set({ isActive: true }).where(eq(userProfile.userId, SUPER.id));
    expect(await saveStaffAccess(SUPER, { userId: target, superAdmin: false, grants: [g(RLC, "accountant")] })).toEqual(
      { ok: true },
    );
  });
});

describe("an institution admin gives roles in their own institution only", () => {
  it("cannot give Super Admin, nor change a Super Admin", async () => {
    const id = await person("no-super", { grants: [[RLC, "accountant"]] });
    expect(await saveStaffAccess(ADMIN_LC, { userId: id, superAdmin: true, grants: [] })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await roleOf(id)).toBeNull();
    const boss = await person("a-super", { superAdmin: true });
    expect(
      await saveStaffAccess(ADMIN_LC, { userId: boss, superAdmin: false, grants: [g(RLC, "accountant")] }),
    ).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await roleOf(boss)).toBe("super_admin");
  });

  it("cannot write the other institution's lines, and leaves its grants intact", async () => {
    const id = await person("elsewhere", {
      grants: [
        [RZG, "admission_officer"],
        [RLC, "accountant"],
      ],
    });
    expect(
      await saveStaffAccess(ADMIN_LC, { userId: id, superAdmin: false, grants: [g(RZG, "accountant")] }),
    ).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await grantsOf(id)).toEqual(["RLC:accountant", "RZG:admission_officer"]);
    // a save of their own line leaves the RZG grant as it was
    expect(
      await saveStaffAccess(ADMIN_LC, { userId: id, superAdmin: false, grants: [g(RLC, "admission_officer")] }),
    ).toEqual({ ok: true });
    expect(await grantsOf(id)).toEqual(["RLC:admission_officer", "RZG:admission_officer"]);
  });

  it("cannot complete Admin of every institution by adding theirs to a person who is admin of the other", async () => {
    const id = await person("admin-rzg", { grants: [[RZG, "institution_admin"]] });
    expect(
      await saveStaffAccess(ADMIN_LC, { userId: id, superAdmin: false, grants: [g(RLC, "institution_admin")] }),
    ).toMatchObject({
      ok: false,
      error: { code: "admin_of_all" },
    });
    expect(await grantsOf(id)).toEqual(["RZG:institution_admin"]);
  });

  it("cannot take away their own admin role", async () => {
    expect(
      await saveStaffAccess(ADMIN_LC, { userId: ADMIN_LC.id, superAdmin: false, grants: [g(RLC, "accountant")] }),
    ).toMatchObject({
      ok: false,
      error: { code: "self_demotion" },
    });
    expect(await grantsOf(ADMIN_LC.id)).toEqual(["RLC:institution_admin"]);
  });

  it("the action refuses a line in another institution before the workflow, and an out-of-reach switch stays locked", async () => {
    const id = await person("crafted", { grants: [[RLC, "accountant"]] });
    session.user = { ...ADMIN_LC, fullName: "Test", email: null };
    const crafted = await saveStaffAccessAction(id, form({ [`grants.${RZG}.accountant`]: "on" }));
    expect(code(crafted)).toBe("forbidden");
    expect(await grantsOf(id)).toEqual(["RLC:accountant"]);
    expect(code(await saveStaffAccessAction(id, form({ [`grants.${RLC}.admission_officer`]: "on" })))).toBe("ok");
    expect(await grantsOf(id)).toEqual(["RLC:admission_officer"]);
    expect(await unlockAction("masters", "staff_access", id)).toEqual({ ok: true });
    session.user = {
      ...authUserFor("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "admission_officer", RLC),
      fullName: "Test",
      email: null,
    };
    expect(await unlockAction("masters", "staff_access", id)).toMatchObject({ ok: false });
    expect(code(await saveStaffAccessAction(id, form({ [`grants.${RLC}.accountant`]: "on" })))).toBe("forbidden");
  });
});

describe("the invite follows the same rules", () => {
  const invite = (actor: typeof SUPER, label: string, extra: Partial<Parameters<typeof inviteStaff>[1]> = {}) =>
    inviteStaff(actor, {
      email: `${label}-${RUN}@example.test`,
      fullName: `Fictional ${label}`,
      superAdmin: false,
      grants: [],
      ...extra,
    });
  const authUsers = async (label: string) =>
    db().execute(sql`select id from auth.users where email = ${`${label}-${RUN}@example.test`}`);

  it("an institution admin invites an officer for their own institution", async () => {
    const r = await invite(ADMIN_LC, "inv-ok", { grants: [g(RLC, "admission_officer")] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    made.push(r.data.userId);
    expect(await grantsOf(r.data.userId)).toEqual(["RLC:admission_officer"]);
    expect(await roleOf(r.data.userId)).toBeNull();
  });

  it("a second invite of a person who has not accepted yet changes nothing and deletes nothing", async () => {
    const first = await invite(SUPER, "inv-again", { grants: [g(RLC, "accountant")] });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    made.push(first.data.userId);
    const again = await invite(ADMIN_LC, "inv-again", { grants: [g(RLC, "admission_officer")] });
    expect(again).toMatchObject({ ok: false, error: { code: "already_invited" } });
    expect(await authUsers("inv-again")).toHaveLength(1);
    expect(await grantsOf(first.data.userId)).toEqual(["RLC:accountant"]);
  });

  it("refuses the other institution, Super Admin, no role and Admin of every institution, creating no account", async () => {
    expect(await invite(ADMIN_LC, "inv-rzg", { grants: [g(RZG, "accountant")] })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await invite(ADMIN_LC, "inv-super", { superAdmin: true })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await invite(SUPER, "inv-none")).toMatchObject({ ok: false, error: { code: "no_role" } });
    expect(
      await invite(SUPER, "inv-all", { grants: [g(RZG, "institution_admin"), g(RLC, "institution_admin")] }),
    ).toMatchObject({ ok: false, error: { code: "admin_of_all" } });
    for (const l of ["inv-rzg", "inv-super", "inv-none", "inv-all"]) expect(await authUsers(l), l).toHaveLength(0);
  });

  it("a Super Admin invites a Super Admin; the invite action checks each institution", async () => {
    const r = await invite(SUPER, "inv-super-ok", { superAdmin: true });
    expect(r.ok).toBe(true);
    if (r.ok) made.push(r.data.userId);
    session.user = { ...ADMIN_LC, fullName: "Test", email: null };
    const crafted = await inviteStaffAction(
      undefined,
      form({
        email: `inv-crafted-${RUN}@example.test`,
        fullName: "Fictional Crafted",
        [`grants.${RZG}.accountant`]: "on",
      }),
    );
    expect(crafted).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await authUsers("inv-crafted")).toHaveLength(0);
  });
});
