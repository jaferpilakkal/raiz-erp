import "./setup";
import { readFileSync } from "node:fs";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { loadAuthUser } from "@/lib/auth/profile";
import { ACTIONS, may } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { changeLog, staffAccess } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { broken, RLC, RZG } from "./forms";

// Roles per institution (docs/plans/roles.md, task 2): staff_access carries a role, key (user, institution, role).
const OFFICER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // seeded: admission officer at Raiz Global
const REASON = `test-grant-${Date.now()}`;
const ACTOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

afterAll(async () => {
  await db().execute(
    sql`delete from staff_access where user_id = ${OFFICER} and not (institution_id = ${RZG} and role = 'admission_officer')`,
  );
});

describe("staff_access.role", () => {
  it("refuses a row without a role", async () => {
    await expect(
      db().execute(sql`insert into staff_access (user_id, institution_id) values (${OFFICER}, ${RLC})`),
    ).rejects.toThrow();
  });

  it("accepts two roles at one institution, and refuses the same role twice", async () => {
    await db().insert(staffAccess).values({ userId: OFFICER, institutionId: RZG, role: "accountant" });
    const rows = await db().select().from(staffAccess).where(eq(staffAccess.userId, OFFICER));
    expect(
      rows
        .filter((r) => r.institutionId === RZG)
        .map((r) => r.role)
        .sort(),
    ).toEqual(["accountant", "admission_officer"]);
    await expect(
      db().insert(staffAccess).values({ userId: OFFICER, institutionId: RZG, role: "accountant" }),
    ).rejects.toThrow();
  });

  it("accepts the institution_admin role; the profile role may be null", async () => {
    const rows = await db().execute<{ role: string | null }>(
      sql`select p.role from user_profile p where p.user_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'`,
    );
    expect(rows[0].role).toBeNull();
    const [g] = await db()
      .select()
      .from(staffAccess)
      .where(eq(staffAccess.userId, "ffffffff-ffff-4fff-8fff-ffffffffffff"));
    expect(g).toMatchObject({ institutionId: RLC, role: "institution_admin" });
  });

  it("the migration's backfill UPDATE copies each profile role onto that user's grant rows", async () => {
    // replay the migration's own statement on temp copies of both tables (they shadow the real ones), then roll back
    const file = readFileSync("supabase/migrations/20261207203726_roles_per_institution.sql", "utf8");
    const update = file.split("--> statement-breakpoint").find((st) => st.trim().startsWith('UPDATE "staff_access"'));
    expect(update).toBeTruthy();
    const ROLLBACK = new Error("rollback");
    const u1 = "11111111-1111-4111-8111-111111111111";
    const u2 = "22222222-2222-4222-8222-222222222222";
    let seen: { user_id: string; institution_id: string; role: string }[] = [];
    await db()
      .transaction(async (tx) => {
        await tx.execute(sql`create temp table user_profile (user_id uuid, role user_role) on commit drop`);
        await tx.execute(
          sql`create temp table staff_access (user_id uuid, institution_id uuid, role user_role) on commit drop`,
        );
        await tx.execute(sql`insert into user_profile values (${u1}, 'admission_officer'), (${u2}, 'accountant')`);
        await tx.execute(
          sql`insert into staff_access (user_id, institution_id) values (${u1}, ${RZG}), (${u1}, ${RLC}), (${u2}, ${RLC})`,
        );
        await tx.execute(sql.raw(update!));
        seen = [
          ...(await tx.execute<{ user_id: string; institution_id: string; role: string }>(
            sql`select user_id, institution_id, role::text as role from staff_access`,
          )),
        ];
        throw ROLLBACK;
      })
      .catch((e) => {
        if (e !== ROLLBACK) throw e;
      });
    expect(seen).toHaveLength(3);
    for (const r of seen) expect(r.role).toBe(r.user_id === u1 ? "admission_officer" : "accountant");
  });

  it("a profile says only who is a Super Admin, and no grant says it (DR-52)", async () => {
    const profile = db().execute(sql`update user_profile set role = 'accountant' where user_id = ${OFFICER}`);
    expect(await broken(profile)).toBe("user_profile_role");
    const grant = db().insert(staffAccess).values({ userId: OFFICER, institutionId: RZG, role: "super_admin" });
    expect(await broken(grant)).toBe("staff_access_role");
  });

  it("the migration empties the leftover roles and touches no other: a Super Admin keeps every right", async () => {
    const file = readFileSync("supabase/migrations/20261219133512_s1_guards.sql", "utf8");
    const leftovers = file.split("--> statement-breakpoint").slice(0, 2);
    const ROLLBACK = new Error("rollback");
    const [admin, officer] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
    let profiles: object[] = [];
    let grants: object[] = [];
    await db()
      .transaction(async (tx) => {
        await tx.execute(sql`create temp table user_profile (user_id uuid, role user_role) on commit drop`);
        await tx.execute(sql`create temp table staff_access (user_id uuid, role user_role) on commit drop`);
        await tx.execute(
          sql`insert into user_profile values (${admin}, 'super_admin'), (${officer}, 'admission_officer'), (${RZG}, null)`,
        );
        await tx.execute(sql`insert into staff_access values (${admin}, 'super_admin'), (${officer}, 'accountant')`);
        for (const statement of leftovers) await tx.execute(sql.raw(statement));
        profiles = [...(await tx.execute<{ role: string }>(sql`select role::text from user_profile where role is not null`))]; // prettier-ignore
        grants = [...(await tx.execute<{ role: string }>(sql`select user_id, role::text from staff_access`))];
        throw ROLLBACK;
      })
      .catch((e) => {
        if (e !== ROLLBACK) throw e;
      });
    expect(profiles).toEqual([{ role: "super_admin" }]);
    expect(grants).toEqual([{ user_id: officer, role: "accountant" }]);

    const me = (await loadAuthUser(ACTOR))!;
    expect(me.superAdmin).toBe(true);
    for (const action of ACTIONS) expect(may(me, action), action).toBe(true);
  });

  it("every grant row in the seed has a role", async () => {
    const [r] = await db().execute<{ n: number }>(sql`select count(*)::int as n from staff_access where role is null`);
    expect(r.n).toBe(0);
  });

  it("the audit trigger records a grant with its actor", async () => {
    await withActor(ACTOR, REASON, (tx) =>
      tx.insert(staffAccess).values({ userId: OFFICER, institutionId: RLC, role: "accountant" }),
    );
    const logs = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "staff_access"), eq(changeLog.rowId, OFFICER), eq(changeLog.reason, REASON)));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: "insert", actorUserId: ACTOR });
    expect(logs[0].new).toMatchObject({ institution_id: RLC, role: "accountant" });
  });
});
