import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { enrolment, feeChangeNote } from "@/lib/db/schema";
import { broken } from "./forms";

// M13 task 2: fee_change_note's own guards (insert-only like M12's money rows), written straight at the database.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `M13S-${Date.now()}`;
let enr: typeof enrolment.$inferSelect;

const refused = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return (e as { cause?: { message?: string } }).cause?.message ?? String(e);
  }
};

beforeAll(async () => {
  [enr] = await db().select().from(enrolment).orderBy(enrolment.id).limit(1);
});
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // insert-only by trigger
    await tx.execute(sql`delete from fee_change_note where summary like ${TAG + "%"}`);
  });
});

describe("fee_change_note", () => {
  const row = (over: Partial<typeof feeChangeNote.$inferInsert> = {}) => ({
    enrolmentId: enr.id,
    feePlanVersion: 2,
    summary: `${TAG} unticked December transport (330)`,
    createdBy: ADMIN,
    ...over,
  });

  it("takes a row with or without a note, and needs a summary and a real student", async () => {
    const ins = (over: Partial<typeof feeChangeNote.$inferInsert>) =>
      broken(db().insert(feeChangeNote).values(row(over)));
    expect(await ins({})).toBe("");
    expect(await ins({ note: "Family away in December" })).toBe("");
    expect(await ins({ enrolmentId: "00000000-0000-4000-8000-000000000000" })).toBe(
      "fee_change_note_enrolment_id_enrolment_id_fk",
    );
    expect(await ins({ createdBy: "00000000-0000-4000-8000-000000000000" })).toBe(
      "fee_change_note_created_by_user_profile_user_id_fk",
    );
  });

  it("is never changed, deleted or truncated", async () => {
    const [n] = await db().insert(feeChangeNote).values(row()).returning();
    expect(await refused(db().update(feeChangeNote).set({ summary: "x" }).where(eq(feeChangeNote.id, n.id)))).toContain(
      "are kept",
    );
    expect(await refused(db().delete(feeChangeNote).where(eq(feeChangeNote.id, n.id)))).toContain("are kept");
    expect(await refused(db().execute(sql`truncate table fee_change_note cascade`))).toContain("are kept");
  });

  it("is audited, and the Data API roles hold nothing on it", async () => {
    const [n] = await db().insert(feeChangeNote).values(row()).returning();
    const logs = await db().execute<{ action: string }>(
      sql`select action from change_log where table_name = 'fee_change_note' and row_id = ${n.id}`,
    );
    expect(logs.map((l) => l.action)).toEqual(["insert"]);
    const r = await db().execute<{ n: number }>(sql`select count(*)::int n from information_schema.role_table_grants
      where grantee in ('anon', 'authenticated') and table_name = 'fee_change_note'`);
    expect(r[0].n).toBe(0);
  });
});
