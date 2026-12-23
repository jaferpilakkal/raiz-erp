import "./setup";
import { rolesFor } from "./users";
import { and, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { familiesOf, familyEmails } from "@/lib/db/families";
import {
  document,
  emailSend,
  enrolment,
  family,
  familyLink,
  familyLogin,
  familyRequest,
  leaveRequest,
  student,
  transportRequest,
  unlockEvent,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { approveApplication } from "@/lib/workflows/approve";
import { sendEmail } from "@/lib/workflows/email";
import { claimInvitation, familyOfEmail, openLink } from "@/lib/workflows/family/login";
import { familyOf } from "./family";
import { fixtures, gradeId, OFFICER, RLC, RZG } from "./forms";

// Stage 4 task 3.2: what the office does with a family's record, through the real actions. CI has no Auth key and no
// mailbox: the admin API and the mail are stand-ins; that older sessions end is tests/e2e/families.spec.ts.
const session = vi.hoisted(() => ({ user: null as unknown }));
const after = vi.hoisted(() => ({ jobs: [] as Promise<unknown>[] }));
const admin = vi.hoisted(() => ({ passwords: [] as string[] }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void after.jobs.push(fn()) }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    auth: { admin: { updateUserById: async (id: string) => (admin.passwords.push(id), { error: null }) } },
    storage: { from: () => ({ download: async () => ({ data: null, error: new Error("none") }) }) },
  }),
}));
const actions = await import("@/lib/actions/families");
const { unlockAction } = await import("@/lib/actions/unlock");

const TAG = `s4office-${Date.now()}`;
const address = (label: string) => `${label}.${TAG}@example.com`;
const officer = (institutionId: string) => {
  session.user = {
    id: OFFICER,
    ...rolesFor("admission_officer", [institutionId]),
    isActive: true,
    institutionIds: [institutionId],
    fullName: "Fictional",
    email: null,
    employmentId: null,
  } satisfies SessionUser;
  return session.user as SessionUser;
};
const fd = (o: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(o)) form.set(k, v);
  return form;
};
const taken: { to: string; subject: string; text: string }[] = [];
const settled = async () => {
  await Promise.all(after.jobs.splice(0));
};

const f = fixtures(TAG);
const users: string[] = [];
const made: string[] = []; // the families
afterAll(async () => {
  useTransport(null);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from unlock_event where record = 'family'`);
    for (const id of made) await tx.execute(sql`delete from email_send where family_id = ${id}`);
  });
  await f.cleanup();
  if (users.length) await db().execute(sql`delete from auth.users where id in ${sql`(${sql.join(users.map((u) => sql`${u}::uuid`), sql`, `)})`}`); // prettier-ignore
});

async function admitted(label: string, over: Record<string, unknown> = {}) {
  const id = await f.submit({ email: address(label), fatherMobile: "+971 50 000 0101", ...over });
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  const familyId = await familyOf(e!.studentId);
  made.push(familyId);
  const [s] = await db().select().from(student).where(eq(student.id, e!.studentId));
  return { familyId, studentId: s!.id, admissionNo: s!.admissionNo, enrolmentId: e!.id };
}
const familyRow = async (id: string) => (await db().select().from(family).where(eq(family.id, id)))[0]!;
const loginOf = async (id: string) => (await db().select().from(familyLogin).where(eq(familyLogin.familyId, id)))[0];
const linkIn = (text: string) => /choose-password\?token=([\w-]{43})/.exec(text)![1]!;
const letters = async (studentId: string) =>
  (
    await db()
      .select({ version: document.version })
      .from(document)
      .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
      .where(and(eq(enrolment.studentId, studentId), eq(document.kind, "admission_letter")))
      .orderBy(desc(document.version))
  )[0]!.version;

/** What the newest letter of a child says, as one text. */
const printed = async (studentId: string) =>
  JSON.stringify(
    (
      await db()
        .select({ snapshot: document.snapshot })
        .from(document)
        .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
        .where(and(eq(enrolment.studentId, studentId), eq(document.kind, "admission_letter")))
        .orderBy(desc(document.version))
    )[0]!.snapshot,
  );

let a: Awaited<ReturnType<typeof admitted>>;
let b: Awaited<ReturnType<typeof admitted>>;
let userId = "";
beforeAll(async () => {
  useTransport({ sendMail: async (m: object) => void taken.push(m as (typeof taken)[number]) });
  a = await admitted("first");
  b = await admitted("second", { fatherMobile: "+971 50 000 0202" });
  // the first family was invited and chose a password
  await claimInvitation(a.familyId, address("first"));
  const [u] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${`family-${a.familyId}@parents.raiz.invalid`}, 'authenticated', 'authenticated') returning id`,
  );
  users.push((userId = u!.id));
  await db().update(familyLogin).set({ userId, passwordSetAt: new Date() }).where(eq(familyLogin.familyId, a.familyId));
});

describe("the login email, behind the switch", () => {
  const save = async (email: string, version?: number) =>
    actions.saveLoginAction(
      a.familyId,
      fd({ version: String(version ?? (await familyRow(a.familyId)).version), email }),
    );

  it("is unlocked only by an office that holds the family, and recorded", async () => {
    officer(RZG);
    expect((await unlockAction("family", "login", a.familyId)).ok).toBe(false);
    expect(await save(address("thief"))).toMatchObject({ ok: false, error: { code: "not_found" } });
    officer(RLC);
    expect(await unlockAction("family", "login", a.familyId)).toEqual({ ok: true });
    const rows = await db().select().from(unlockEvent).where(eq(unlockEvent.recordId, a.familyId));
    expect(rows).toMatchObject([{ record: "family", section: "login", actorUserId: OFFICER }]);
  });

  it("refuses another family's email at the field, and a page that is out of date", async () => {
    officer(RLC);
    expect(await save(address("second").toUpperCase())).toMatchObject({
      ok: false,
      error: { fields: { email: "Another family already has this email." } },
    });
    expect(await save(address("new"), 99)).toMatchObject({ ok: false, error: { code: "stale" } });
    expect((await familyRow(a.familyId)).loginEmail).toBe(address("first"));
    expect(admin.passwords).toEqual([]);
  });

  it("ends the old login, its links and its sessions, and invites the new address", async () => {
    officer(RLC);
    taken.length = 0;
    await db().insert(familyLink).values({ familyId: a.familyId, kind: "password", tokenHash: `${TAG}-old`, until: new Date(Date.now() + 3_600_000) }); // prettier-ignore
    expect(await save(` ${address("new").toUpperCase()} `)).toEqual({ ok: true });
    await settled();
    expect((await familyRow(a.familyId)).loginEmail).toBe(address("new"));
    expect(await loginOf(a.familyId)).toMatchObject({ userId: null, passwordSetAt: null });
    expect((await loginOf(a.familyId))!.invitedAt).not.toBeNull();
    expect(admin.passwords).toEqual([userId]); // Supabase ends every session of the sign-in that had the old one
    expect(await familyOfEmail(address("first"))).toBeNull();
    const links = await db()
      .select()
      .from(familyLink)
      .where(eq(familyLink.tokenHash, `${TAG}-old`));
    expect(links[0]!.until.getTime()).toBeLessThanOrEqual(Date.now());
    expect(taken.map((m) => m.to)).toEqual([address("new")]);
    expect(await openLink(linkIn(taken[0]!.text))).toEqual({ email: address("new") });
    // later mail goes to the new address
    taken.length = 0;
    await sendEmail({ kind: "allocated", enrolmentId: a.enrolmentId }, { id: OFFICER });
    expect(taken.map((m) => m.to)).toEqual([address("new")]);
  });

  it("is recorded on the family's mail, one line a mail, in words", async () => {
    const rows = await familyEmails(a.familyId);
    expect(rows.map((r) => r.what)).toEqual([`Division allocated for ${TAG} Child 0`, "Invitation to sign in"]);
    expect(rows.every((r) => r.sent && !r.failed.length)).toBe(true);
  });

  it("says in Emails sent what the answer was, where the row can tell", async () => {
    const c = await admitted("answers");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, c.enrolmentId));
    const at = (minute: number) => new Date(Date.UTC(2027, 0, 1, 8, minute));
    const year = { enrolmentId: e!.id, institutionId: e!.institutionId, academicYearId: e!.academicYearId };
    const answered = (minute: number) => ({ answeredBy: OFFICER, answeredAt: at(minute) });
    const leave = (minute: number, outcome: "approved" | "rejected") => ({
      ...year,
      ...answered(minute),
      outcome,
      answerReason: outcome === "rejected" ? "No" : null,
      fromDate: "2027-05-03",
      toDate: "2027-05-03",
      reason: "x",
      askedBy: OFFICER,
    });
    const mail = (minute: number, kind: "leave_answered" | "transport_answered" | "family_answered") => ({
      kind,
      familyId: c.familyId,
      enrolmentId: kind === "family_answered" ? null : e!.id,
      toAddress: address("answers"),
      status: "sent" as const,
      sentAt: at(minute),
    });
    await withActor(OFFICER, "test", async (tx) => {
      await tx.insert(leaveRequest).values([leave(0, "approved"), leave(10, "rejected"), leave(20, "approved"), leave(21, "rejected")]); // prettier-ignore
      await tx.insert(transportRequest).values({ ...year, ...answered(0), kind: "stop", months: 1, askedBy: OFFICER, outcome: "accepted" }); // prettier-ignore
      await tx.insert(familyRequest).values({ familyId: c.familyId, about: "contacts", ask: "x", askedBy: OFFICER, ...answered(0), outcome: "declined", answerReason: "No" }); // prettier-ignore
      await tx.insert(emailSend).values([
        mail(1, "leave_answered"),
        mail(11, "leave_answered"),
        // two answers went out after both were saved: neither row can tell which was its own
        mail(22, "leave_answered"),
        mail(23, "leave_answered"),
        mail(1, "transport_answered"),
        mail(1, "family_answered"),
      ]);
    });
    const words = (await familyEmails(c.familyId)).filter((r) => r.at < at(60)).map((r) => [r.at.getUTCMinutes(), r.what]); // prettier-ignore
    const name = `${TAG} Child`;
    expect(words.filter(([, w]) => String(w).startsWith("Leave"))).toEqual(
      [
        [23, "answered"],
        [22, "answered"],
        [11, "rejected"],
        [1, "approved"],
      ].map(([minute, said]) => [
        minute,
        expect.stringMatching(new RegExp(`^Leave request for ${name} \\d+ ${said}$`)),
      ]),
    );
    expect(words).toContainEqual([1, expect.stringMatching(/^Transport request for .* accepted$/)]);
    expect(words).toContainEqual([1, "Change request declined"]);
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.delete(leaveRequest).where(eq(leaveRequest.enrolmentId, e!.id));
      await tx.delete(transportRequest).where(eq(transportRequest.enrolmentId, e!.id));
      await tx.delete(familyRequest).where(eq(familyRequest.familyId, c.familyId));
      await tx.delete(emailSend).where(eq(emailSend.familyId, c.familyId));
    });
  });

  it("invites a family that had no email, once one is given behind the lock", async () => {
    const c = await admitted("later");
    await db().update(family).set({ loginEmail: null }).where(eq(family.id, c.familyId));
    await db().delete(familyLogin).where(eq(familyLogin.familyId, c.familyId));
    officer(RLC);
    taken.length = 0;
    const version = String((await familyRow(c.familyId)).version);
    expect(await actions.saveLoginAction(c.familyId, fd({ version, email: address("now") }))).toEqual({ ok: true });
    await settled();
    expect(taken.map((m) => [m.to, m.subject])).toEqual([[address("now"), "Your Raiz login"]]);
    expect(await openLink(linkIn(taken[0]!.text))).toEqual({ email: address("now") });
    expect((await loginOf(c.familyId))!.invitedAt).not.toBeNull();
  });

  it("renews the letter, which prints the email, where the saving office is; the other's stays (Q17)", async () => {
    // a family of its own: one child at each institution
    const here = await admitted("cards");
    const there = await admitted("cards", { institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    expect(there.familyId).toBe(here.familyId);
    const [mine, other] = [await letters(here.studentId), await letters(there.studentId)];
    officer(RLC);
    const version = String((await familyRow(here.familyId)).version);
    expect(await actions.saveLoginAction(here.familyId, fd({ version, email: address("cards-new") }))).toEqual({
      ok: true,
    });
    await settled();
    expect(await letters(here.studentId)).toBe(mine + 1);
    expect(await letters(there.studentId)).toBe(other);
    expect(await printed(here.studentId)).toContain(address("cards-new"));
    expect(await printed(there.studentId)).not.toContain(address("cards-new"));
  });
});

describe("Send a new invitation", () => {
  it("is refused within a minute, then ends the one before", async () => {
    officer(RLC);
    taken.length = 0;
    const send = () => actions.sendInvitationAction(a.familyId);
    expect(await send()).toMatchObject({ ok: false, error: { code: "too_soon" } });
    await db()
      .update(familyLogin)
      .set({ invitedAt: sql`now() - interval '2 minutes'` })
      .where(eq(familyLogin.familyId, a.familyId));
    const first = await db().select().from(familyLink).where(eq(familyLink.familyId, a.familyId));
    expect(await send()).toMatchObject({ ok: true });
    await settled();
    expect(taken.map((m) => m.to)).toEqual([address("new")]);
    const live = (await db().select().from(familyLink).where(eq(familyLink.familyId, a.familyId))).filter(
      (l) => !l.usedAt && l.until.getTime() > Date.now(),
    );
    expect(live).toHaveLength(1);
    expect(first.map((l) => l.id)).not.toContain(live[0]!.id);
  });

  it("a mail the mailbox refuses leaves no invitation; a family with no email is refused", async () => {
    officer(RLC);
    await db().update(familyLogin).set({ invitedAt: null }).where(eq(familyLogin.familyId, a.familyId));
    useTransport({ sendMail: async () => Promise.reject(new Error("550")) });
    await actions.sendInvitationAction(a.familyId);
    await settled();
    expect((await loginOf(a.familyId))!.invitedAt).toBeNull();
    useTransport({ sendMail: async (m: object) => void taken.push(m as (typeof taken)[number]) });
    const none = await admitted("noemail");
    await db().update(family).set({ loginEmail: null }).where(eq(family.id, none.familyId));
    expect(await actions.sendInvitationAction(none.familyId)).toMatchObject({ error: { code: "no_email" } });
    useTransport(null);
    expect(await actions.sendInvitationAction(a.familyId)).toMatchObject({ error: { code: "email_off" } });
    useTransport({ sendMail: async (m: object) => void taken.push(m as (typeof taken)[number]) });
  });
});

describe("Invite all with email off", () => {
  it("is refused and queues nobody", async () => {
    officer(RLC);
    useTransport(null);
    const queued = async () =>
      (await db().select().from(familyLogin)).filter((l) => l.inviteQueuedAt).map((l) => l.familyId);
    const before = await queued();
    expect(await actions.inviteAllAction()).toMatchObject({ ok: false, error: { code: "email_off" } });
    expect(await queued()).toEqual(before);
    useTransport({ sendMail: async (m: object) => void taken.push(m as (typeof taken)[number]) });
  });
});

describe("Add a child", () => {
  const add = (familyId: string, admissionNo: string) =>
    actions.addChildAction(familyId, undefined, fd({ admissionNo }));

  it("moves a brother into the family with his record; the family left empty loses its login", async () => {
    officer(RZG);
    expect(await add(a.familyId, b.admissionNo)).toMatchObject({ ok: false });
    officer(RLC);
    expect(await add(a.familyId, a.admissionNo)).toMatchObject({ error: { code: "already" } });
    expect(await add(a.familyId, "RZ-0000-000")).toMatchObject({ error: { code: "not_found" } });
    await claimInvitation(b.familyId, address("second"));
    const before = await letters(b.studentId);
    const mine = await letters(a.studentId);
    expect(await add(a.familyId, b.admissionNo)).toMatchObject({ ok: true });
    expect(await familyOf(b.studentId)).toBe(a.familyId);
    expect(await familyRow(b.familyId)).toMatchObject({ loginEmail: null });
    expect((await loginOf(b.familyId))!.closedAt).not.toBeNull();
    // the letter printed the other father's number, so the child gets a new one; the others' stay
    expect(await letters(b.studentId)).toBe(before + 1);
    expect(await letters(a.studentId)).toBe(mine);
    const [shown] = await familiesOf(officer(RLC), [a.familyId]);
    expect(shown!.children.map((c) => c.studentId).sort()).toEqual([a.studentId, b.studentId].sort());
    expect(await familiesOf(officer(RLC), [b.familyId])).toEqual([]);
  });

  it("is refused where the other family is another institution's", async () => {
    const other = await admitted("other", { institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    officer(RLC);
    expect(await add(a.familyId, other.admissionNo)).toMatchObject({ error: { code: "not_allowed" } });
    expect(await familyOf(other.studentId)).toBe(other.familyId);
    expect(await familyRow(other.familyId)).toMatchObject({ loginEmail: address("other") });
  });

  it("is refused for a child of the other institution, though a brother of theirs is this one's", async () => {
    const ours = await admitted("mixed");
    const theirs = await admitted("mixed", { institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    expect(theirs.familyId).toBe(ours.familyId);
    officer(RLC);
    expect(await add(a.familyId, theirs.admissionNo)).toMatchObject({ error: { code: "not_allowed" } });
    expect(await familyOf(theirs.studentId)).toBe(ours.familyId);
    expect(await add(a.familyId, ours.admissionNo)).toMatchObject({ ok: true }); // their own they may
  });
});
