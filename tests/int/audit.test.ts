import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { changeLog, institution } from "@/lib/db/schema";

const ACTOR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const created: string[] = [];

afterAll(async () => {
  for (const id of created)
    await withActor(ACTOR, "cleanup", (tx) => tx.delete(institution).where(eq(institution.id, id)));
});

describe("audit trigger", () => {
  it("a write through withActor records the actor and reason", async () => {
    const [row] = await withActor(ACTOR, "test", (tx) =>
      tx
        .insert(institution)
        .values({
          name: "Test School",
          shortCode: `T${Date.now() % 100000}`,
          receiptNoFormat: "TEST-{YYYY}-{N}",
          creditNoteFormat: "TEST-CN-{YYYY}-{N}",
        })
        .returning({ id: institution.id }),
    );
    created.push(row.id);
    const [log] = await db().select().from(changeLog).where(eq(changeLog.rowId, row.id));
    expect(log).toMatchObject({ actorUserId: ACTOR, tableName: "institution", action: "insert", reason: "test" });
  });

  it("an update logs only the changed columns", async () => {
    const [row] = await withActor(ACTOR, "test", (tx) =>
      tx
        .insert(institution)
        .values({
          name: "Test School 2",
          shortCode: `U${Date.now() % 100000}`,
          receiptNoFormat: "TEST-{YYYY}-{N}",
          creditNoteFormat: "TEST-CN-{YYYY}-{N}",
        })
        .returning({ id: institution.id }),
    );
    created.push(row.id);
    await withActor(ACTOR, "unlock", (tx) =>
      tx.update(institution).set({ address: "Example Road" }).where(eq(institution.id, row.id)),
    );
    const logs = await db().select().from(changeLog).where(eq(changeLog.rowId, row.id));
    const upd = logs.find((l) => l.action === "update");
    expect(upd?.changedColumns).toEqual(["address"]);
    expect(upd?.actorUserId).toBe(ACTOR);
  });

  it("a write without an actor is recorded with a null actor, never silently unlogged", async () => {
    const [row] = await db()
      .insert(institution)
      .values({
        name: "No Actor",
        shortCode: `N${Date.now() % 100000}`,
        receiptNoFormat: "TEST-{YYYY}-{N}",
        creditNoteFormat: "TEST-CN-{YYYY}-{N}",
      })
      .returning({ id: institution.id });
    created.push(row.id);
    const [log] = await db().select().from(changeLog).where(eq(changeLog.rowId, row.id));
    expect(log.actorUserId).toBeNull();
  });

  it("change_log is append-only", async () => {
    await expect(db().execute(sql`update change_log set reason = 'x'`)).rejects.toThrow();
    await expect(db().execute(sql`delete from change_log`)).rejects.toThrow();
  });
});

describe("schema guards", () => {
  it("RLS is enabled on every public table and there are zero policies", async () => {
    const tables = await db().execute<{ relname: string; relrowsecurity: boolean }>(
      sql`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(tables.length).toBeGreaterThan(0);
    for (const t of tables) expect(t.relrowsecurity, t.relname).toBe(true);
    const policies = await db().execute(sql`select 1 from pg_policies where schemaname = 'public'`);
    expect(policies.length).toBe(0);
  });

  it("every public table except change_log and rate_limit (request counters, not business data) has the audit trigger", async () => {
    const rows = await db().execute<{ relname: string }>(
      sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('change_log', 'rate_limit')
          and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname like 'audit_%')`,
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });
});
