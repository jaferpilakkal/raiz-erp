import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { changeLog, division, staffAccess, staffMember } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { addTeacherInput } from "@/lib/validators/teachers";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code } from "./forms";
import { cleanStaff, personOf, testStaff, type StaffValues } from "./staff";
import { authUserFor } from "./users";

// Stage 2 task 2.2: Add teacher and Take off the list (T2).
const mails = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    auth: {
      admin: {
        inviteUserByEmail: async (email: string) => {
          const [had] = await db().execute(sql`select 1 from auth.users where email = ${email}`);
          if (had) return { data: { user: null }, error: { code: "email_exists", message: "registered" } };
          mails.push(email);
          const [u] = await db().execute<{ id: string }>(
            sql`insert into auth.users (id, email, aud, role, invited_at) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated', now()) returning id`,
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
const { addTeacher, takeOffList } = await import("@/lib/workflows/teachers/list");

const RUN = Date.now();
const address = (label: string) => `${label}-${RUN}@example.test`;
let a: TestBooks;
let b: TestBooks;
let room: string; // a division of this year at a
beforeAll(async () => {
  [a, b] = [await testBooks("TLA", null), await testBooks("TLB", null)];
  const year = await yearAt(a.id);
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(sql`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select ${a.id}, ${year}, program_id, id, 'TL', 20 from grade where institution_id = ${a.id} limit 1
      returning id`),
  );
  room = made.id;
});
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // a division is removed, never deleted
    await tx.delete(division).where(inArray(division.institutionId, [a.id, b.id]));
  });
  await cleanStaff([a.id, b.id]);
  await db().execute(sql`delete from auth.users where email like ${`%-${RUN}@example.test`}`);
  await cleanBooks([a.id, b.id]);
});

const coordinator = () => authUserFor(SUPER, "academic_coordinator", a.id);
const add = (staffId: string, email = "", institutionId = a.id, actor = coordinator()) =>
  addTeacher(actor, addTeacherInput.parse({ institutionId, staffId, email }));
/** A person on the staff list, employed at `a` unless told otherwise; the person's id. */
const person = async (over: Partial<StaffValues> = {}, at = a.id) => personOf(await testStaff(at, over));
const record = async (id: string) => (await db().select().from(staffMember).where(eq(staffMember.id, id)))[0];
const rolesOf = async (id: string) => {
  const { userId } = await record(id);
  if (!userId) return [];
  const rows = await db().select().from(staffAccess).where(eq(staffAccess.userId, userId));
  return rows.map((g) => `${g.institutionId === a.id ? "a" : "b"}:${g.role}`).sort();
};

describe("Add teacher", () => {
  it("invites a person without a login once; a second add changes nothing", async () => {
    const id = await person({ email: address("tariq") });
    expect(code(await add(id, address("tariq").toUpperCase()))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:teacher"]);
    expect(code(await add(id))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:teacher"]);
    expect(mails.filter((m) => m === address("tariq"))).toHaveLength(1);
  });

  it("refuses an email that is not the record's, none at all, and one another record holds", async () => {
    const known = await person({ email: address("noor") });
    expect(code(await add(known, address("else")))).toBe("other_email");
    expect(code(await add(known))).toBe("no_email");
    const unknown = await person();
    expect(code(await add(unknown, address("noor")))).toBe("email_in_use");
    expect([(await record(known)).userId, (await record(unknown)).userId]).toEqual([null, null]);
    expect(mails.filter((m) => m === address("noor") || m === address("else"))).toEqual([]);
  });

  it("saves a typed email on a record that has none, with who did it in the change log", async () => {
    const id = await person({}, b.id); // the other institution employs them
    expect(code(await add(id, address("salma")))).toBe("ok");
    expect((await record(id)).email).toBe(address("salma"));
    expect(await rolesOf(id)).toEqual(["a:teacher"]);
    const log = await db()
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tableName, "staff_member"), eq(changeLog.rowId, id), eq(changeLog.actorUserId, SUPER)));
    expect(log.length).toBeGreaterThan(1); // made by the test, then the email
  });

  it("is the coordinator's own institution alone", async () => {
    const id = await person({ email: address("omar") });
    expect(code(await add(id, address("omar"), b.id))).toBe("not_found");
    expect((await record(id)).userId).toBeNull();
  });

  it("refuses someone who has left, and someone who is not on the staff list", async () => {
    const gone = await person({ joinedOn: "2025-01-15", lastDay: "2025-06-30", leavingReason: "resigned", isActive: false }); // prettier-ignore
    expect(code(await add(gone, address("gone")))).toBe("left");
    expect(code(await add(crypto.randomUUID()))).toBe("not_found");
    expect(mails).not.toContain(address("gone"));
  });
});

describe("Take off the list", () => {
  it("ends the Teacher role there and frees the class; other roles and the login stay", async () => {
    const id = await person({ email: address("yusuf") });
    expect(code(await add(id, address("yusuf")))).toBe("ok");
    const { userId } = await record(id);
    await withActor(SUPER, "test", async (tx) => {
      await tx.insert(staffAccess).values([
        { userId: userId!, institutionId: a.id, role: "accountant" },
        { userId: userId!, institutionId: b.id, role: "teacher" },
      ]);
      await tx.update(division).set({ classTeacherId: id, classTeacherSince: today() }).where(eq(division.id, room));
    });
    expect(code(await takeOffList(coordinator(), { institutionId: b.id, staffId: id }))).toBe("not_found");
    expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: id }))).toBe("ok");
    expect(await rolesOf(id)).toEqual(["a:accountant", "b:teacher"]);
    expect((await record(id)).userId).toBe(userId);
    const [d] = await db().select().from(division).where(eq(division.id, room));
    expect([d.classTeacherId, d.classTeacherSince]).toEqual([null, null]);
    expect(code(await takeOffList(coordinator(), { institutionId: a.id, staffId: id }))).toBe("not_found");
  });
});
