import "./setup";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { changeLog, staffAccess } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { RLC, RZG } from "./forms";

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

  it("leaves every seeded staff member with the role they had", async () => {
    // the seed's profile roles (what the backfill copies); a grant row keeps its user's profile role
    const rows = await db().execute<{ user_id: string; role: string; profile: string }>(
      sql`select a.user_id, a.role::text as role, p.role::text as profile
          from staff_access a join user_profile p using (user_id)
          where p.role is not null and a.user_id <> ${OFFICER}`,
    );
    expect(rows.length).toBe(4);
    for (const r of rows) expect(r.role).toBe(r.profile);
    const seeded = await db().execute<{ n: number }>(
      sql`select count(*)::int as n from staff_access where role is null`,
    );
    expect(seeded[0].n).toBe(0);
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
