import "./setup";
import { rolesFor } from "./users";
import { and, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { familiesOf, invitable } from "@/lib/db/families";
import { emailSend, enrolment, family, familyLogin, feePlan, student } from "@/lib/db/schema";
import { useTransport } from "@/lib/email/mailer";
import { queueInvitations, sendQueued } from "@/lib/workflows/family/invitations";
import { gradeId, JUNIOR, OFFICER, RLC, YEAR } from "./forms";

// Stage 4 task 3.4: "Invite all", about 40 an hour. A stand-in mailbox; the families are made straight in the tables.
const TAG = `s4inv-${Date.now()}`;
const OFFICE: AuthUser = {
  id: OFFICER,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const address = (label: string | number) => `f${label}.${TAG}@example.com`;
const taken: string[] = [];
let refuse: (to: string) => boolean = () => false;
const stub = {
  sendMail: async (mail: object) => {
    const { to } = mail as { to: string };
    if (refuse(to)) throw new Error("550 mailbox full");
    taken.push(to);
  },
};

const made: string[] = [];
const students: string[] = [];
const plans: string[] = [];

/** A family with a child at school here, and this login email. */
async function make(label: string, email: string | null = address(label)) {
  const grade = await gradeId("GRADE-7");
  const facts = { institutionId: RLC, academicYearId: YEAR, gradeId: grade, admissionType: "new" as const };
  const [{ id }] = await db().insert(family).values({ loginEmail: email }).returning({ id: family.id });
  made.push(id);
  const [{ id: studentId }] = await db()
    .insert(student)
    .values({
      familyId: id,
      admissionNo: `${TAG}-${label}`.toUpperCase(),
      fullName: `${TAG} ${label}`,
      dob: "2015-01-01",
      gender: "boy",
    }) // prettier-ignore
    .returning({ id: student.id });
  students.push(studentId);
  const [fp] = await db()
    .insert(feePlan)
    .values({ ...facts, ...frozenPlan() })
    .returning();
  plans.push(fp!.id);
  await db()
    .insert(enrolment)
    .values({ ...facts, studentId, programId: JUNIOR, feePlanId: fp!.id });
  return id;
}

/** "Invite all", then only this file's families left marked, in the order they were made (the seed's are not ours). */
async function queued() {
  await queueInvitations(OFFICE);
  await db().update(familyLogin).set({ inviteQueuedAt: null }).where(notInArray(familyLogin.familyId, made));
  for (const [i, id] of made.entries())
    await db()
      .update(familyLogin)
      .set({ inviteQueuedAt: sql`now() - make_interval(secs => ${made.length - i})` })
      .where(and(eq(familyLogin.familyId, id), isNotNull(familyLogin.inviteQueuedAt)));
}
const marked = async () =>
  (
    await db()
      .select({ id: familyLogin.familyId })
      .from(familyLogin)
      .where(and(inArray(familyLogin.familyId, made), isNotNull(familyLogin.inviteQueuedAt)))
  ).length;
const loginOf = async (id: string) => (await db().select().from(familyLogin).where(eq(familyLogin.familyId, id)))[0]!;

beforeEach(() => {
  refuse = () => false;
  useTransport(stub);
});
beforeAll(async () => {
  for (let i = 0; i < 45; i++) await make(String(i));
}, 60_000);

afterAll(async () => {
  useTransport(null);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(emailSend).where(inArray(emailSend.familyId, made));
  });
  // the seed's families were marked and unmarked: their empty logins go
  await db().execute(
    sql`delete from family_login where user_id is null and invited_at is null and invite_queued_at is null`,
  );
  await db().delete(enrolment).where(inArray(enrolment.studentId, students));
  await db().delete(feePlan).where(inArray(feePlan.id, plans));
  await db().delete(student).where(inArray(student.id, students));
});

describe("Invite all", () => {
  it("sends 40, the oldest marks first, and keeps the rest for the next run", async () => {
    await queued();
    expect(await marked()).toBe(45);
    expect(await sendQueued()).toBe(40);
    expect(taken).toEqual(Array.from({ length: 40 }, (_, i) => address(i)));
    expect(await marked()).toBe(5);
    expect((await loginOf(made[0]!)).invitedAt).not.toBeNull();
    expect(await sendQueued()).toBe(5);
    expect(await marked()).toBe(0);
    // run again, and marked again within 7 days: nothing more
    expect(await sendQueued()).toBe(0);
    await queued();
    expect(await sendQueued()).toBe(0);
    expect(taken).toHaveLength(45);
  }, 60_000);

  it("two runs at once send each family one mail", async () => {
    taken.length = 0;
    await db()
      .update(familyLogin)
      .set({ invitedAt: sql`now() - interval '8 days'` })
      .where(inArray(familyLogin.familyId, made));
    await queued();
    const counts = await Promise.all([sendQueued(), sendQueued()]);
    expect(counts[0]! + counts[1]!).toBe(45);
    expect(new Set(taken).size).toBe(45);
    expect(taken).toHaveLength(45);
  }, 60_000);

  it("stops at the first refusal; a refused address goes to the back and holds nobody up", async () => {
    taken.length = 0;
    await db()
      .update(familyLogin)
      .set({ invitedAt: sql`now() - interval '8 days'` })
      .where(inArray(familyLogin.familyId, made));
    await queued();
    refuse = (to) => to === address(0); // refused for good
    expect(await sendQueued()).toBe(0);
    expect(await marked()).toBe(45);
    expect(await loginOf(made[0]!)).toMatchObject({ invitedAt: null });
    expect(await sendQueued({ left: 2 })).toBe(2);
    expect(taken).toEqual([address(1), address(2)]);
    expect(await sendQueued()).toBe(40);
    // the refused one comes up again after the others, ends that run, and keeps its mark
    expect(await sendQueued()).toBe(2);
    expect(await marked()).toBe(1);
  }, 60_000);

  it("finds a mail whose run died between claim and send again after an hour, not before", async () => {
    await db().update(familyLogin).set({ inviteQueuedAt: null }).where(inArray(familyLogin.familyId, made));
    const died = (minutes: number) =>
      db()
        .update(familyLogin)
        .set({
          inviteQueuedAt: sql`now() - interval '3 hours'`,
          invitedAt: sql`now() - make_interval(mins => ${minutes})`,
        })
        .where(eq(familyLogin.familyId, made[0]!));
    taken.length = 0;
    await died(30);
    expect(await sendQueued()).toBe(0);
    expect(taken).toEqual([]);
    await died(61);
    expect(await sendQueued()).toBe(1);
    expect(taken).toEqual([address(0)]);
    expect(await marked()).toBe(0);
  });

  it("takes only a family with an email, no login and no invitation in the last 7 days", async () => {
    await db()
      .update(familyLogin)
      .set({ inviteQueuedAt: null, invitedAt: sql`now()` })
      .where(inArray(familyLogin.familyId, made));
    await db()
      .update(familyLogin)
      .set({ invitedAt: sql`now() - interval '8 days'` })
      .where(eq(familyLogin.familyId, made[0]!));
    const none = await make("none", null);
    const fresh = await make("fresh");
    const [u] = await db().execute<{ id: string }>(
      sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${address("has")}, 'authenticated', 'authenticated') returning id`,
    );
    const has = await make("has");
    await db().insert(familyLogin).values({ familyId: has, userId: u!.id });
    const mine = (await familiesOf(OFFICE, made)).filter((x) => invitable(x)).map((x) => x.id);
    expect(mine.sort()).toEqual([made[0], fresh].sort());
    expect(none).toBeDefined();
    await db().delete(familyLogin).where(eq(familyLogin.familyId, has));
    await db().execute(sql`delete from auth.users where id = ${u!.id}`);
  });

  it("with email off nothing is claimed", async () => {
    await queued();
    useTransport(null);
    const before = await marked();
    expect(await sendQueued()).toBe(0);
    expect(await marked()).toBe(before);
  });
});
