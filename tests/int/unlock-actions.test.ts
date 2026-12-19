import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { activityLog } from "@/lib/db/review";
import { division, enrolment, exportLog, unlockEvent, userProfile } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { saveApplicationSection } from "@/lib/workflows/review";
import { code, fixtures, gradeId, JUNIOR, OFFICER, RLC, RZG, row, YEAR } from "./forms";

// The real server action, with only the session stubbed: what a crafted request would reach (screen 13: the lock
// switch records who unlocked, before the section opens).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
const { unlockAction } = await import("@/lib/actions/unlock");

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const as = (id: string, role: Role, ...institutionIds: string[]) => {
  session.user = {
    id,
    ...rolesFor(role, institutionIds),
    isActive: true,
    institutionIds,
    fullName: "Test",
    email: null,
    employmentId: null,
  } satisfies SessionUser;
};
const events = (recordId: string) => db().select().from(unlockEvent).where(eq(unlockEvent.recordId, recordId));

const TAG = `unlock-${Date.now()}`;
const f = fixtures(TAG);
let form: string;
let enrolmentId: string;
let divisionId: string;
let earlier: string[]; // unlock events already there: the only ones left after this file

beforeAll(async () => {
  earlier = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
  form = await f.submit(); // a Raiz Learning Centre form
  const approvedForm = await f.submit();
  await f.confirm(approvedForm);
  const r = await approveApplication(OFFICER, approvedForm);
  if (!r.ok) throw new Error(r.error.message);
  enrolmentId = (await db().select().from(enrolment).where(eq(enrolment.applicationId, approvedForm)))[0].id;
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: TAG,
      capacity: 20,
    })
    .returning();
  divisionId = d.id;
}, 30_000);
afterAll(async () => {
  // unlock events are append-only (a trigger refuses deletes); this file's own fictional ones go, with triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlier));
  });
  await f.cleanup();
  await db().delete(division).where(eq(division.id, divisionId));
});

describe("turning a lock switch on records who unlocked", () => {
  it("an unlock writes one row with the actor, the record and the section", async () => {
    as(OFFICER, "admission_officer", RLC);
    expect(await unlockAction("application", "father", form)).toEqual({ ok: true });
    const rows = await events(form);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorUserId: OFFICER,
      record: "application",
      recordId: form,
      section: "father",
      academicYearId: null,
    });
  });

  it("a Cancel after the unlock (no save) leaves the row, and the Activity log shows it with who", async () => {
    // Cancel is client-only: the row written at the unlock is all there is, and it stays
    const before = (await events(form)).length;
    const log = await activityLog(form);
    expect(log.filter((e) => e.title === "Father unlocked")).toHaveLength(before);
    expect(log.find((e) => e.title === "Father unlocked")?.actorName).toBe("Demo Officer (Learning Centre)");
  });

  it("an unlock then a save shows both, the unlock first", async () => {
    as(OFFICER, "admission_officer", RLC);
    expect(await unlockAction("application", "mother", form)).toEqual({ ok: true });
    const a = await row(form);
    const saved = await saveApplicationSection(OFFICER, form, {
      version: a.version,
      motherName: "Fictional Mother",
      motherProfession: "Architect",
      motherMobile: null,
      motherWhatsapp: null,
      motherEmail: null,
    });
    expect(code(saved)).toBe("ok");
    const titles = (await activityLog(form)).map((e) => e.title ?? e.reason);
    expect(titles.indexOf("Mother unlocked")).toBeGreaterThan(-1);
    expect(titles.indexOf("Mother unlocked")).toBeLessThan(titles.lastIndexOf("unlock"));
  });

  it("each section asks the permission and the institution scope of its own save; a refusal writes nothing", async () => {
    const before = await db().select().from(unlockEvent);
    const refused: [string, () => void, () => ReturnType<typeof unlockAction>][] = [
      // the other institution's officer
      ["out of scope", () => as(OFFICER, "admission_officer", RZG), () => unlockAction("application", "father", form)],
      // a coordinator cannot change a form, its fees or its discount (requirements §5)
      ["form", () => as(COORD, "academic_coordinator", RLC), () => unlockAction("application", "student", form)],
      ["form photo", () => as(COORD, "academic_coordinator", RLC), () => unlockAction("application", "photo", form)],
      [
        "form documents",
        () => as(COORD, "academic_coordinator", RLC),
        () => unlockAction("application", "documents", form),
      ],
      ["fees", () => as(COORD, "academic_coordinator", RLC), () => unlockAction("application", "fees", form)],
      ["discount", () => as(COORD, "academic_coordinator", RLC), () => unlockAction("application", "discount", form)],
      // an officer cannot manage divisions; nobody but the super admin unlocks masters
      ["division", () => as(OFFICER, "admission_officer", RLC), () => unlockAction("division", "division", divisionId)],
      ["masters", () => as(OFFICER, "admission_officer", RLC), () => unlockAction("masters", "years", RLC)],
      ["staff", () => as(COORD, "academic_coordinator", RLC), () => unlockAction("masters", "staff_access", COORD)],
      // a student record of the other institution
      ["student", () => as(COORD, "academic_coordinator", RZG), () => unlockAction("enrolment", "father", enrolmentId)],
      // crafted input: an unknown section, an unknown or malformed id, a year on a scoped record
      ["section", () => as(ADMIN, "super_admin"), () => unlockAction("application", "letter", form)],
      ["unknown id", () => as(ADMIN, "super_admin"), () => unlockAction("application", "father", crypto.randomUUID())],
      ["bad id", () => as(ADMIN, "super_admin"), () => unlockAction("application", "father", "1 or 1=1")],
      ["no id", () => as(ADMIN, "super_admin"), () => unlockAction("division", "division")],
      ["year", () => as(ADMIN, "super_admin"), () => unlockAction("application", "father", form, YEAR)],
      ["record", () => as(ADMIN, "super_admin"), () => unlockAction("letter" as "masters", "years", RLC)],
    ];
    for (const [name, signIn, unlock] of refused) {
      signIn();
      expect(code(await unlock()), name).toBe("not_found");
    }
    const inactive = {
      id: ADMIN,
      ...rolesFor("super_admin", []),
      isActive: false,
      institutionIds: [],
      fullName: "T",
      email: null,
      employmentId: null,
    };
    session.user = inactive;
    expect(code(await unlockAction("masters", "years", RLC))).toBe("not_found");
    expect(await db().select().from(unlockEvent)).toHaveLength(before.length);
  });

  it("every record kind is recorded for the staff who may save it", async () => {
    as(COORD, "academic_coordinator", RLC);
    expect(await unlockAction("division", "division", divisionId)).toEqual({ ok: true });
    expect(await unlockAction("enrolment", "photo", enrolmentId)).toEqual({ ok: true });
    expect(await unlockAction("enrolment", "documents", enrolmentId)).toEqual({ ok: true });
    as(OFFICER, "admission_officer", RLC);
    expect(await unlockAction("application", "confirm", form)).toEqual({ ok: true });
    expect(await unlockAction("application", "photo", form)).toEqual({ ok: true });
    expect(await unlockAction("application", "documents", form)).toEqual({ ok: true });
    expect(await unlockAction("application", "fees", form)).toEqual({ ok: true });
    as(ADMIN, "super_admin");
    expect(await unlockAction("masters", "fees", RLC, YEAR)).toEqual({ ok: true });
    expect(await unlockAction("masters", "programs")).toMatchObject({ ok: false }); // each institution has its own
    expect(await unlockAction("masters", "programs", RLC)).toEqual({ ok: true });
    expect(await events(divisionId)).toMatchObject([{ actorUserId: COORD, record: "division", section: "division" }]);
    const onEnrolment = await events(enrolmentId); // no order asked for, so compared as a set
    expect(onEnrolment.every((e) => e.actorUserId === COORD && e.record === "enrolment")).toBe(true);
    expect(onEnrolment.map((e) => e.section).sort()).toEqual(["documents", "photo"]);
    expect((await events(RLC)).filter((e) => e.section === "fees").at(-1)).toMatchObject({ actorUserId: ADMIN, record: "masters", academicYearId: YEAR }); // prettier-ignore
    const lists = await db().select().from(unlockEvent).where(eq(unlockEvent.section, "programs"));
    expect(lists.at(-1)).toMatchObject({ actorUserId: ADMIN, record: "masters", recordId: RLC });
  });

  it("the table is append-only and every scoped row names its record", async () => {
    const [e] = await events(form);
    await expect(db().update(unlockEvent).set({ section: "mother" }).where(eq(unlockEvent.id, e.id))).rejects.toThrow();
    await expect(db().delete(unlockEvent).where(eq(unlockEvent.id, e.id))).rejects.toThrow();
    await expect(
      db().insert(unlockEvent).values({ actorUserId: OFFICER, record: "application", section: "father" }),
    ).rejects.toThrow();
  });

  it("a staff account that unlocked and exported can still be deleted, and its rows stay (go-live B10)", async () => {
    const [{ id }] = await db().execute<{ id: string }>(
      sql`insert into auth.users (id, email, aud, role)
          values (gen_random_uuid(), ${`${TAG}@raiz.test`}, 'authenticated', 'authenticated') returning id`,
    );
    await db().insert(userProfile).values({ userId: id, fullName: "Temporary Staff", role: "super_admin" });
    as(id, "super_admin");
    expect(await unlockAction("masters", "years", RLC)).toEqual({ ok: true });
    const [exported] = await db()
      .insert(exportLog)
      .values({ actorUserId: id, what: "submissions_csv", filters: {}, rowCount: 0 })
      .returning();
    // what Authentication → Users → Delete does: the profile goes by cascade
    await db().execute(sql`delete from auth.users where id = ${id}`);
    expect(await db().select().from(userProfile).where(eq(userProfile.userId, id))).toEqual([]);
    expect(await db().select().from(unlockEvent).where(eq(unlockEvent.actorUserId, id))).toHaveLength(1);
    expect(await db().select().from(exportLog).where(eq(exportLog.actorUserId, id))).toHaveLength(1);
    await db().delete(exportLog).where(eq(exportLog.id, exported.id)); // the unlock event goes in afterAll
  });
});
