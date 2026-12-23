import "./setup";
import { createHash } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getUser } from "@/lib/auth";
import { getFamily, signInAddress } from "@/lib/auth/family";
import { loadAuthUser } from "@/lib/auth/profile";
import { db } from "@/lib/db/client";
import { enrolment, family, familyLink, familyLogin, feePlan, guardian, staffAccess, staffEmployment, staffMember, student, userProfile } from "@/lib/db/schema"; // prettier-ignore
import { withActor } from "@/lib/db/with-actor";
import { joinFamily, saveFamily } from "@/lib/workflows/family/family";
import { childMoved } from "@/lib/workflows/family/requests";
import { askNewPassword, choosePassword, claimInvitation, familyOfEmail, makeLink, openLink, undoInvitation } from "@/lib/workflows/family/login"; // prettier-ignore
import { fixtures, gradeId, JUNIOR, OFFICER, RLC, row, YEAR } from "./forms";
import { frozenPlan } from "@/tests/factories";
import { familyOf } from "./family";
import { insertStaff, personOf, staffValues } from "./staff";

// Stage 4 task 2.1: two logins with one email, and a family's links (ADR-059). CI has no Auth key, so the admin API is
// a stand-in that writes auth.users, and `session` says who is signed in; the real sign-in, the refusals and the end of
// older sessions are tests/e2e/family.spec.ts.
const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: session.user } }) } }),
  supabaseAdmin: () => ({
    auth: {
      admin: {
        createUser: async ({ email, password }: { email: string; password: string }) => {
          if (password === WEAK) return { data: { user: null }, error: { code: "weak_password" } };
          return { data: { user: { id: await authUser(email) } }, error: null };
        },
        updateUserById: async (id: string, { password }: { password: string }) =>
          password === WEAK
            ? { data: { user: null }, error: { code: "weak_password" } }
            : { data: { user: { id } }, error: null },
      },
    },
  }),
}));

const WEAK = "password-password";
const PASSWORD = "Family-pass-12345";
const RUN = Date.now();
const address = (label: string) => `${label}-${RUN}@example.test`;
const users: string[] = [];
const families: string[] = [];
const f = fixtures(`login-${RUN}`);

async function authUser(email: string) {
  const [u] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated') returning id`,
  );
  users.push(u!.id);
  return u!.id;
}

const children: { studentId: string; feePlanId: string }[] = [];
/** A child at school, without which a family has no login (gap 5). */
async function childOf(familyId: string, label: string) {
  const facts = { institutionId: RLC, academicYearId: YEAR, gradeId: await gradeId("GRADE-7"), admissionType: "new" as const }; // prettier-ignore
  const [{ studentId }] = await db()
    .insert(student)
    .values({
      familyId,
      admissionNo: `${label}-${RUN}`.toUpperCase(),
      fullName: "Fictional Child",
      dob: "2015-01-01",
      gender: "boy",
    })
    .returning({ studentId: student.id });
  const [{ feePlanId }] = await db()
    .insert(feePlan)
    .values({ ...facts, ...frozenPlan() })
    .returning({ feePlanId: feePlan.id });
  await db()
    .insert(enrolment)
    .values({ ...facts, studentId, programId: JUNIOR, feePlanId });
  children.push({ studentId, feePlanId });
}

/** A family with this login email and an invited login; its link's token. */
async function invited(label: string) {
  const [{ id }] = await db().insert(family).values({ loginEmail: address(label) }).returning({ id: family.id }); // prettier-ignore
  families.push(id);
  await db().insert(guardian).values({ familyId: id, relation: "mother", fullName: "Fictional Mother" });
  await childOf(id, label);
  const token = (await claimInvitation(id, address(label)))!;
  return { id, token, email: address(label) };
}
const loginOf = async (id: string) => (await db().select().from(familyLogin).where(eq(familyLogin.familyId, id)))[0]!;
const linksOf = (id: string) => db().select().from(familyLink).where(eq(familyLink.familyId, id));
const signedInAs = (id: string, email = "x@example.test") => (session.user = { id, email });
const age = (token: string) =>
  db()
    .update(familyLink)
    .set({ until: sql`now() - interval '1 second'` })
    .where(eq(familyLink.tokenHash, createHash("sha256").update(token).digest("hex")));

let staff: string;
beforeAll(async () => {
  staff = await authUser(address("both"));
  await withActor(OFFICER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId: staff, fullName: "Staff And Parent" });
    await tx.insert(staffAccess).values({ userId: staff, institutionId: RLC, role: "admission_officer" });
  });
});

afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const [person] = await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.userId, staff));
    if (person) {
      await tx.delete(staffEmployment).where(eq(staffEmployment.staffId, person.id));
      await tx.delete(staffMember).where(eq(staffMember.id, person.id));
    }
    await tx.delete(staffAccess).where(eq(staffAccess.userId, staff));
    await tx.delete(userProfile).where(eq(userProfile.userId, staff));
    if (families.length) {
      await tx.delete(familyLink).where(inArray(familyLink.familyId, families));
      await tx.delete(familyLogin).where(inArray(familyLogin.familyId, families));
    }
    for (const id of users) await tx.execute(sql`delete from auth.users where id = ${id}`);
  });
  await f.cleanup();
  const ids = children.map((c) => c.studentId);
  await db().delete(enrolment).where(inArray(enrolment.studentId, ids));
  await db()
    .delete(feePlan)
    .where(
      inArray(
        feePlan.id,
        children.map((c) => c.feePlanId),
      ),
    );
  await db().delete(student).where(inArray(student.id, ids));
});

describe("a staff member and a family with one email (B6, DR-29)", () => {
  let familyId: string;
  let userId: string;
  beforeAll(async () => {
    const made = await invited("both");
    familyId = made.id;
    expect(await choosePassword(made.token, PASSWORD)).toEqual({ ok: true, familyId });
    userId = (await loginOf(familyId)).userId!;
  });

  it("has two sign-ins: the family's is made under an address of ours", async () => {
    const [made] = await db().execute<{ email: string }>(sql`select email from auth.users where id = ${userId}`);
    expect(made!.email).toBe(signInAddress(familyId));
    expect(userId).not.toBe(staff);
  });

  it("a family's session is nobody to the staff pages, a staff session nobody to the family's", async () => {
    signedInAs(userId, signInAddress(familyId));
    expect(await loadAuthUser(userId)).toBeNull();
    expect(await getUser()).toBeNull();
    expect(await getFamily()).toEqual({ userId, familyId, email: address("both"), name: "Fictional Mother" });
    signedInAs(staff, address("both"));
    expect(await getUser()).toMatchObject({ id: staff });
    expect(await getFamily()).toBeNull();
  });

  it("a leaver's staff login ends and her family login stays", async () => {
    const values = await staffValues(RLC, { userId: staff, lastDay: "2026-01-31", leavingReason: "resigned" });
    const gone = await withActor(OFFICER, "test", (tx) => insertStaff(tx, values));
    expect(await personOf(gone)).toBeTruthy();
    expect(await loadAuthUser(staff)).toBeNull();
    signedInAs(userId);
    expect(await getFamily()).toMatchObject({ familyId });
  });
});

describe("a family's links (gap 6)", () => {
  it("is kept as its hash, opens without being used up, and works once", async () => {
    const { id, token, email } = await invited("once");
    const [link] = await linksOf(id);
    expect(link!.tokenHash).not.toContain(token);
    expect(link!.kind).toBe("invite");
    expect(Math.round((link!.until.getTime() - link!.createdAt.getTime()) / 3600_000)).toBe(7 * 24);
    expect(await openLink(token)).toEqual({ email });
    expect(await openLink(token)).toEqual({ email });
    expect(await choosePassword(token, PASSWORD)).toMatchObject({ ok: true });
    expect(await openLink(token)).toBeNull();
    expect(await choosePassword(token, PASSWORD)).toEqual({ ok: false, code: "expired" });
    expect(await loginOf(id)).toMatchObject({ passwordSetAt: expect.any(Date), userId: expect.any(String) });
    expect(await openLink("nothing-like-a-token")).toBeNull();
  });

  it("two posts of one link at once: one wins", async () => {
    const { token } = await invited("twice");
    const both = await Promise.all([choosePassword(token, PASSWORD), choosePassword(token, PASSWORD)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
  });

  it("a refused password leaves the link usable", async () => {
    const { token } = await invited("weak");
    expect(await choosePassword(token, WEAK)).toEqual({ ok: false, code: "weak_password" });
    expect(await choosePassword(token, PASSWORD)).toMatchObject({ ok: true });
  });

  it("an old one and an ended one do nothing", async () => {
    const old = await invited("old");
    await age(old.token);
    expect(await openLink(old.token)).toBeNull();
    expect(await choosePassword(old.token, PASSWORD)).toEqual({ ok: false, code: "expired" });
    const ended = await invited("ended");
    await withActor(null, "test", (tx) => makeLink(tx, ended.id, "password"));
    expect(await openLink(ended.token)).toBeNull();
  });

  it("a new password uses the same sign-in and ends the links before it", async () => {
    const { id, token, email } = await invited("again");
    await choosePassword(token, PASSWORD);
    const { userId } = await loginOf(id);
    const first = (await askNewPassword(email))!;
    const second = (await askNewPassword(email))!;
    expect(first).toMatchObject({ kind: "family_password", familyId: id });
    expect(await openLink(first.token)).toBeNull();
    expect(await choosePassword(second.token, "Another-pass-12345")).toMatchObject({ ok: true });
    expect((await loginOf(id)).userId).toBe(userId);
    const links = await linksOf(id);
    expect(links.filter((l) => !l.usedAt && l.until > new Date())).toEqual([]);
  });

  it("forgot password works before a password was ever chosen, and not for an unknown or uninvited email", async () => {
    const { id, email, token } = await invited("never");
    expect(await askNewPassword(email)).toMatchObject({ familyId: id });
    expect(await askNewPassword(address("nobody"))).toBeNull();
    await undoInvitation(id, token); // a claim taken back: no login yet
    expect(await askNewPassword(email)).toBeNull();
    expect(await familyOfEmail(email)).toBeNull();
    expect(await claimInvitation(id, email)).toEqual(expect.any(String));
    expect(await claimInvitation(id, email)).toBeNull();
  });

  it("a mail on its way to an email that is being changed carries no invitation", async () => {
    const { id, email, token } = await invited("slow-mail");
    await undoInvitation(id, token);
    let claiming!: Promise<string | null>;
    let settled = false;
    await withActor(OFFICER, "test", async (tx) => {
      await saveFamily(tx, id, { loginEmail: address("slow-mail-to") });
      claiming = claimInvitation(id, email).finally(() => (settled = true)); // the mail read the old email before
      await new Promise((r) => setTimeout(r, 300));
      expect(settled).toBe(false); // it waits for the change
    });
    expect(await claiming).toBeNull();
    expect((await linksOf(id)).filter((l) => l.until > new Date())).toEqual([]);
    expect(await claimInvitation(id, address("slow-mail-to"))).toEqual(expect.any(String)); // the new one is invited
  });

  it("the login email changed: whoever had the old one is out, and the new one is invited", async () => {
    const { id, token, email } = await invited("moved");
    await withActor(OFFICER, "test", (tx) => saveFamily(tx, id, { villaDetails: "Villa 9" }));
    expect(await openLink(token)).not.toBeNull(); // another change ends nothing
    await withActor(OFFICER, "test", (tx) => saveFamily(tx, id, { loginEmail: address("moved-to") }));
    expect(await openLink(token)).toBeNull();
    expect(await familyOfEmail(email)).toBeNull();
    expect(await familyOfEmail(address("moved-to"))).toBeNull(); // not before its own invitation

    // the new address chooses a password, then turns out to be wrong too: session, password and links end
    const second = (await claimInvitation(id, address("moved-to")))!;
    expect((await choosePassword(second, PASSWORD)).ok).toBe(true);
    const { userId } = await loginOf(id);
    signedInAs(userId!);
    expect(await getFamily()).toMatchObject({ familyId: id });
    const forgot = (await askNewPassword(address("moved-to")))!;
    await withActor(OFFICER, "test", (tx) => saveFamily(tx, id, { loginEmail: address("moved-again") }));
    expect(await getFamily()).toBeNull();
    expect(await openLink(forgot.token)).toBeNull();
    expect(await loginOf(id)).toMatchObject({ userId: null, invitedAt: null, passwordSetAt: null });
    expect(await familyOfEmail(address("moved-again"))).toBeNull();
    // the right address is invited, and takes the same sign-in over with a password of its own
    expect((await choosePassword((await claimInvitation(id, address("moved-again")))!, `${PASSWORD}-2`)).ok).toBe(true);
    expect((await loginOf(id)).userId).toBe(userId);
  });

  it("a family left with no child is closed", async () => {
    const form = await f.submit({ email: address("only") });
    await f.confirm(form);
    const { approveApplication } = await import("@/lib/workflows/approve");
    expect((await approveApplication(OFFICER, form)).ok).toBe(true);
    const [{ id: studentId }] = await db().execute<{ id: string }>(
      sql`select id from student where created_from_application_id = ${form}`,
    );
    const old = await familyOf(studentId);
    families.push(old);
    const token = (await claimInvitation(old, address("only")))!;
    await choosePassword(token, PASSWORD);
    const link = (await askNewPassword(address("only")))!;
    signedInAs((await loginOf(old)).userId!);
    expect(await getFamily()).toMatchObject({ familyId: old });

    // the only child re-registers with another family's email: approval's half moves the child there
    await db()
      .insert(family)
      .values({ loginEmail: address("elsewhere") });
    const again = { ...(await row(form)), email: address("elsewhere") };
    await withActor(OFFICER, "test", async (tx) => {
      const { familyId } = await joinFamily(tx, again, { id: studentId, familyId: old });
      await tx.execute(sql`update student set family_id = ${familyId} where id = ${studentId}`);
      await childMoved(tx, OFFICER, studentId, old, familyId);
    });
    expect((await loginOf(old)).closedAt).toBeInstanceOf(Date);
    expect(await getFamily()).toBeNull();
    expect(await openLink(link.token)).toBeNull();
    expect(await familyOfEmail(address("only"))).toBeNull();
  });
});
