import "./setup";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { changeLog, hrSetting, institution } from "@/lib/db/schema";
import { cleanBooks } from "./books";

const ACTOR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const created: string[] = [];

afterAll(() => cleanBooks(created));

class Rollback extends Error {}
/** What `check` finds once the mistake is in the database; the mistake never stays. */
async function planted<T>(mistake: SQL, check: (tx: Tx) => Promise<T>): Promise<T> {
  let found: T;
  await db()
    .transaction(async (tx) => {
      await tx.execute(mistake);
      found = await check(tx);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
  return found!;
}

describe("audit trigger", () => {
  it("a write through withActor records the actor and reason", async () => {
    const [row] = await withActor(ACTOR, "test", (tx) =>
      tx
        .insert(institution)
        .values({
          name: "Test School",
          shortCode: `T${Date.now() % 100000}`,
          admissionNoFormat: "TEST-{YYYY}-{NNN}",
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
          admissionNoFormat: "TEST-{YYYY}-{NNN}",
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
        admissionNoFormat: "TEST-{YYYY}-{NNN}",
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

  it("a row without an id of its own is logged under the first uuid of its key", async () => {
    const [row] = await withActor(ACTOR, "test", (tx) =>
      tx
        .insert(institution)
        .values({
          name: "Test School 3",
          shortCode: `K${Date.now() % 100000}`,
          admissionNoFormat: "TEST-{YYYY}-{NNN}",
          receiptNoFormat: "TEST-{YYYY}-{N}",
          creditNoteFormat: "TEST-CN-{YYYY}-{N}",
        })
        .returning({ id: institution.id }),
    );
    created.push(row.id);
    await withActor(ACTOR, "test", (tx) =>
      tx.insert(hrSetting).values({ institutionId: row.id, employerNo: "1234567890123" }),
    );
    const logs = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "hr_setting"), eq(changeLog.rowId, row.id)));
    expect(logs).toHaveLength(1);
    expect(logs[0].new).toMatchObject({ institution_id: row.id, employer_no: "1234567890123" });
  });

  it("reading the bell is not logged", async () => {
    const before = await db().$count(changeLog);
    const read = sql`insert into bell_read (user_id, read_to) values (${ACTOR}, now())
      on conflict (user_id) do update set read_to = now()`;
    expect(await planted(read, (tx) => tx.$count(changeLog))).toBe(before);
  });
});

// Records the database keeps whatever the code above it does (the data relations audit, DR-37 and DR-59). Each check
// also runs once with the mistake it is there for, so a check that can no longer see it fails.
describe("schema guards", () => {
  const KEPT = [
    "change_log",
    "unlock_event",
    "email_send",
    "document",
    "salary_advance",
    "salary_adjustment",
    "staff_salary",
    "staff_salary_allowance",
    "appraisal",
    "book_account",
    "staff_member",
    "staff_employment",
    "hr_list_item",
    "issued_number",
    "staff_leave",
    "staff_warning",
    "holiday",
    "number_counter",
    "book_party",
    "export_log",
  ];
  it.each(KEPT)("%s cannot be emptied at once", async (table) => {
    const why = await db()
      .execute(sql`truncate ${sql.identifier(table)} cascade`)
      .then(
        () => "emptied",
        (e: { cause?: { message?: string } }) => e.cause?.message,
      );
    expect(why).toBe(`${table} rows are kept: a correction is a new row`);
  });

  it("the export log only grows (DR-36)", async () => {
    const line = sql`insert into export_log (actor_user_id, what, filters, row_count) values (${ACTOR}, 'example', '{}', 1)`;
    for (const write of [sql`update export_log set row_count = 0`, sql`delete from export_log`]) {
      const why = await planted(line, (tx) => tx.execute(write)).catch((e: { cause?: Error }) => e.cause?.message);
      expect(why).toBe("export_log rows are kept: a correction is a new row");
    }
  });

  /** Tables that refuse or check a DELETE, row by row, and would let TRUNCATE pass. */
  const unguarded = async (exec: Tx | ReturnType<typeof db>) =>
    (
      await exec.execute<{ relname: string }>(
        sql`select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
              and exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal
                and t.tgtype & 1 = 1 and t.tgtype & 2 = 2 and t.tgtype & 8 = 8)
              and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal
                and t.tgtype & 32 = 32 and t.tgenabled = 'O')
            order by c.relname`,
      )
    ).map((r) => r.relname);
  it("every table with a guard on DELETE has one on TRUNCATE", async () => {
    expect(await unguarded(db())).toEqual([]);
    expect(await planted(sql`drop trigger document_no_truncate on document`, unguarded)).toEqual(["document"]);
  });

  /** Triggers of ours that are switched off, or on only for some sessions. */
  const off = async (exec: Tx | ReturnType<typeof db>) =>
    (
      await exec.execute<{ tgname: string }>(
        sql`select t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled <> 'O' order by 1`,
      )
    ).map((r) => r.tgname);
  it("every trigger is switched on, not only there", async () => {
    expect(await off(db())).toEqual([]);
    const mistake = sql`alter table payment disable trigger payment_guard`;
    expect(await planted(mistake, off)).toEqual(["payment_guard"]);
  });

  it("RLS is enabled on every public table and there are zero policies", async () => {
    const without = async (exec: Tx | ReturnType<typeof db>) =>
      (
        await exec.execute<{ relname: string }>(
          sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
        )
      ).map((r) => r.relname);
    expect(await without(db())).toEqual([]);
    expect(await planted(sql`create table planted (id uuid primary key)`, without)).toEqual(["planted"]);
    const policies = await db().execute(sql`select 1 from pg_policies where schemaname = 'public'`);
    expect(policies.length).toBe(0);
  });

  // change_log is the log itself, rate_limit counts requests, bell_read, circular_read and the family's two are what somebody has read: no records
  it("every other public table has the audit trigger", async () => {
    const rows = await db().execute<{ relname: string }>(
      sql`select c.relname from pg_class c
          where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
          and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname like 'audit_%')
          order by c.relname`,
    );
    expect(rows.map((r) => r.relname)).toEqual([
      "bell_read",
      "bus_position",
      "change_log",
      "circular_read",
      "family_bell_read",
      "family_circular_read",
      "rate_limit",
    ]);
  });

  /** What the Data API's roles, or everybody, may do with a table, a view, a sequence or a function of ours. */
  const granted = async (exec: Tx | ReturnType<typeof db>) =>
    (
      await exec.execute<{ what: string }>(
        sql`select x.name || ': ' || coalesce(r.rolname, 'PUBLIC') || ' ' || g.privilege_type as what
            from (
              select c.relname::text as name, coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner)) as acl
              from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
              union all
              select p.proname::text, coalesce(p.proacl, acldefault('f', p.proowner))
              from pg_proc p where p.pronamespace = 'public'::regnamespace
            ) x
            cross join lateral aclexplode(x.acl) g
            left join pg_roles r on r.oid = g.grantee
            where g.grantee = 0 or r.rolname in ('anon', 'authenticated')
            order by 1`,
      )
    ).map((r) => r.what);
  it("the Data API's roles hold nothing: no table, sequence or function", async () => {
    expect(await granted(db())).toEqual([]);
    expect(await planted(sql`grant select on student to anon`, granted)).toEqual(["student: anon SELECT"]);
    const fn = sql`grant execute on function public.audit_row() to public`;
    expect(await planted(fn, granted)).toEqual(["audit_row: PUBLIC EXECUTE"]);
  });

  /** The schemas the Data API's service is pointed at, and what they hold. */
  const exposed = async (exec: Tx | ReturnType<typeof db>) =>
    (
      await exec.execute<{ what: string }>(
        sql`with s as (
              select n.oid, n.nspname::text as name from pg_roles r, unnest(r.rolconfig) c
              join pg_namespace n on n.nspname = any (string_to_array(replace(split_part(c, '=', 2), ' ', ''), ','))
              where r.rolname = 'authenticator' and c like 'pgrst.db_schemas=%'
            )
            select name as what from s
            union all select s.name || '.' || c.relname from s join pg_class c on c.relnamespace = s.oid
            union all select s.name || '.' || p.proname from s join pg_proc p on p.pronamespace = s.oid
            order by 1`,
      )
    ).map((r) => r.what);
  it("the Data API's service sees one schema, which is there and empty", async () => {
    const empty = "pgrst_no_exposed_schemas";
    expect(await exposed(db())).toEqual([empty]);
    const view = sql`create view pgrst_no_exposed_schemas.planted as select 1 as one`;
    expect(await planted(view, exposed)).toEqual([empty, `${empty}.planted`]);
  });
});
