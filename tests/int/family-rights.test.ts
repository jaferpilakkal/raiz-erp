import "./setup";
import { rolesFor } from "./users";
import { and, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { leftBalance } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { feeYear } from "@/lib/db/fee-plan";
import {
  academicYear,
  enrolment,
  family,
  feePlan,
  feePlanLine,
  guardian,
  payment,
  refund,
  student,
  termEntry,
} from "@/lib/db/schema";
import { studentRecord } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { FAMILY_ELSEWHERE, HELD_ELSEWHERE } from "@/lib/validators/students";
import { approveApplication } from "@/lib/workflows/approve";
import { frozenPlan } from "@/tests/factories";
import { familyOf } from "./family";
import { areaId, BUDS, fixtures, gradeId, OFFICER, RLC, RZG } from "./forms";
import { insertPayment, insertRefund } from "./money";

// DR-42, A14, Q18: which office may change a child's details and the family's, through the real actions.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { storage } = vi.hoisted(() => ({ storage: new Map<string, Buffer>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
      }),
    },
  }),
}));
const actions = await import("@/lib/actions/students");
const { unlockAction } = await import("@/lib/actions/unlock");

const TAG = `s4rights-${Date.now()}`;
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
};
const fd = (o: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(o)) form.set(k, v);
  return form;
};

const f = fixtures(TAG);
const made: string[] = []; // the enrolments with money rows
const plans: string[] = [];
afterAll(async () => {
  // money rows are insert-only (a trigger), so these fictional ones go with the triggers off
  if (made.length)
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      for (const t of [termEntry, refund, payment]) await tx.delete(t).where(inArray(t.enrolmentId, made));
    });
  await f.cleanup();
  if (plans.length) await db().delete(feePlan).where(inArray(feePlan.id, plans));
});

async function approved(over: Record<string, unknown>) {
  const id = await f.submit(over);
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0]!;
}

/** The child's completed KG-2 year at Raiz Global (2026–2027), with 9,000 of tuition. */
async function kg2(studentId: string) {
  const [{ id: yearId }] = await db()
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(and(eq(academicYear.institutionId, RZG), eq(academicYear.label, "2026-2027")));
  const grade = await gradeId("KG-2");
  const year = await feeYear(db(), yearId);
  const home = await areaId("Baniyas", RZG);
  return withActor(OFFICER, "test", async (tx) => {
    const facts = { institutionId: RZG, academicYearId: yearId, gradeId: grade, admissionType: "new" as const };
    const [fp] = await tx
      .insert(feePlan)
      .values({ ...facts, ...frozenPlan(year) })
      .returning();
    plans.push(fp!.id);
    await tx.insert(feePlanLine).values({
      feePlanId: fp!.id,
      kind: "tuition",
      label: "Tuition fee",
      chargeBasis: "termly",
      amount: 9000,
      standardAmount: 9000,
      sortOrder: 0,
      monthMask: 0b111 | (0b1111 << 5) | (0b111 << 9),
    });
    const [e] = await tx
      .insert(enrolment)
      .values({
        ...facts,
        studentId,
        programId: BUDS,
        feePlanId: fp!.id,
        status: "completed",
        statusEffectiveDate: "2027-03-31",
        areaId: home,
      })
      .returning();
    made.push(e!.id);
    return e!;
  });
}

const money = (e: typeof enrolment.$inferSelect, amount: number) => ({
  enrolmentId: e.id,
  institutionId: e.institutionId,
  academicYearId: e.academicYearId,
  amount,
  mode: "cash" as const,
  beforeVatFils: amount * 100,
  vatFils: 0,
  createdBy: OFFICER,
});

const studentRow = async (id: string) => (await db().select().from(student).where(eq(student.id, id)))[0]!;
const familyRow = async (studentId: string) =>
  (
    await db()
      .select()
      .from(family)
      .where(eq(family.id, await familyOf(studentId)))
  )[0]!;
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
/** Everything a save of this child could write. */
const written = async (studentId: string) => ({
  student: await studentRow(studentId),
  family: await familyRow(studentId),
  parents: await db()
    .select()
    .from(guardian)
    .where(eq(guardian.familyId, await familyOf(studentId)))
    .orderBy(guardian.relation),
  files: storage.size,
});
const versions = async (studentId: string) => ({
  version: String((await studentRow(studentId)).version),
  familyId: (await familyRow(studentId)).id,
  familyVersion: String((await familyRow(studentId)).version),
});
const father = async (studentId: string, mobile: string) =>
  fd({ ...(await versions(studentId)), fatherName: "Fictional Father", fatherMobile: mobile });
const health = async (studentId: string) =>
  fd({ version: String((await studentRow(studentId)).version), healthNotes: "Fictional note" });
const school = async (studentId: string, area: string, villaDetails: string) =>
  fd({ ...(await versions(studentId)), previousSchool: "NIL", completedClass: "NIL", areaId: area, villaDetails });
const photo = async () => {
  const png = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#4a7" } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(png)], "child.png", { type: "image/png" }));
  return form;
};
const elsewhere = { ok: false, error: { code: "not_allowed", message: HELD_ELSEWHERE } };
const familyElsewhere = { ok: false, error: { code: "not_allowed", message: FAMILY_ELSEWHERE } };
const notFound = { ok: false, error: { code: "not_found" } };

describe("a child who moved from Raiz Global to Raiz Learning Centre", () => {
  const email = `${TAG}@example.com`;
  let old: typeof enrolment.$inferSelect; // Raiz Global's, completed
  let now: typeof enrolment.$inferSelect; // Raiz Learning Centre's
  let child: string;

  it("Raiz Global's officer changes their details while a balance is there, owing or overpaid", async () => {
    now = await approved({ email, gradeId: await gradeId("GRADE-1"), dob: "2020-05-05" });
    child = now.studentId;
    f.students.push(child); // the old year's enrolment has no form: cleaned up by its pupil
    await withActor(OFFICER, "test", (tx) =>
      tx.update(enrolment).set({ transportOptIn: true, pickupPoint: "Gate 1" }).where(eq(enrolment.id, now.id)),
    );
    old = await kg2(child);
    const total = await leftBalance(old.id);
    expect(total).toBeGreaterThan(0);

    officer(RZG);
    expect((await studentRecord(old.id))!.holds).toEqual({ child: true, family: true });
    expect(await unlockAction("enrolment", "father", old.id)).toEqual({ ok: true });
    expect(await actions.saveRecordAction(old.id, "father", await father(child, "+971 50 111 0001"))).toEqual({
      ok: true,
    });

    // a school save through this enrolment never moves the other institution's area or pick-up point
    const theirs = await enrolmentRow(now.id);
    const wathba = await areaId("Al Wathba", RZG);
    expect(await actions.saveRecordAction(old.id, "school", await school(child, wathba, "Villa 2"))).toEqual({
      ok: true,
    });
    expect((await enrolmentRow(old.id)).areaId).toBe(wathba);
    expect(await enrolmentRow(now.id)).toMatchObject({ areaId: theirs.areaId, pickupPoint: "Gate 1" });
    expect(await actions.saveRecordAction(now.id, "father", await father(child, "+971 50 111 0009"))).toMatchObject(
      notFound,
    );
    expect(await actions.savePhotoAction(now.id, await photo())).toMatchObject(notFound);
    expect(await unlockAction("enrolment", "father", now.id)).toMatchObject(notFound);

    await insertPayment({ ...money(old, total + 100), receivedOn: "2026-06-01", receiptNo: `${TAG}-R1` });
    expect(await leftBalance(old.id)).toBe(-100);
    expect(await actions.saveRecordAction(old.id, "father", await father(child, "+971 50 111 0002"))).toEqual({
      ok: true,
    });
    expect(await actions.savePhotoAction(old.id, await photo())).toEqual({ ok: true });
  });

  it("after it is paid up is refused by the save, the photo, the documents and the switch; the other may", async () => {
    await insertRefund({
      ...money(old, 100),
      term: 1,
      refundedOn: "2026-06-02",
      reason: "Paid too much",
      creditNoteNo: `${TAG}-CN1`,
    });
    expect(await leftBalance(old.id)).toBe(0);
    officer(RZG);
    expect((await studentRecord(old.id))!.holds).toEqual({ child: false, family: false });
    const before = await written(child);
    const area = (await enrolmentRow(old.id)).areaId!;
    for (const [section, form] of [
      ["father", await father(child, "+971 50 111 0003")],
      ["school", await school(child, area, "Villa 3")],
      ["health", await health(child)],
    ] as const)
      expect(await actions.saveRecordAction(old.id, section, form)).toEqual(
        section === "father" ? familyElsewhere : elsewhere,
      );
    expect(await actions.savePhotoAction(old.id, await photo())).toEqual(elsewhere);
    const doc = fd({ "doc.passport": "00000000-0000-4000-8000-000000000000.pdf" });
    expect(await actions.saveDocumentsAction(old.id, doc)).toEqual(elsewhere);
    for (const section of ["photo", "documents", "student", "father", "mother", "school", "health"])
      expect(await unlockAction("enrolment", section, old.id)).toEqual(
        section === "father" || section === "mother" ? familyElsewhere : elsewhere,
      );
    expect(await written(child)).toEqual(before);

    officer(RLC);
    expect((await studentRecord(now.id))!.holds).toEqual({ child: true, family: true });
    expect(await unlockAction("enrolment", "father", now.id)).toEqual({ ok: true });
    expect(await actions.saveRecordAction(now.id, "father", await father(child, "+971 50 111 0004"))).toEqual({
      ok: true,
    });
    expect(await actions.savePhotoAction(now.id, await photo())).toEqual({ ok: true });
  });

  it("with a younger sibling at Raiz Global the parents may be changed from the old page, the child's own not", async () => {
    await approved({ email, institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    officer(RZG);
    expect((await studentRecord(old.id))!.holds).toEqual({ child: false, family: true });
    expect(await unlockAction("enrolment", "mother", old.id)).toEqual({ ok: true });
    expect(await actions.saveRecordAction(old.id, "father", await father(child, "+971 50 111 0005"))).toEqual({
      ok: true,
    });
    expect(await unlockAction("enrolment", "health", old.id)).toEqual(elsewhere);
    expect(await actions.saveRecordAction(old.id, "health", await health(child))).toEqual(elsewhere);
  });

  it("a child who has left everywhere is corrected where they last were; the family by who has a child now", async () => {
    await withActor(OFFICER, "test", (tx) =>
      tx
        .update(enrolment)
        .set({ status: "completed", statusEffectiveDate: "2027-03-31" })
        .where(eq(enrolment.id, now.id)),
    );
    made.push(now.id); // its payment goes with the triggers off too
    await insertPayment({ ...money(now, await leftBalance(now.id)), receivedOn: "2026-12-01", receiptNo: `${TAG}-R2` });
    officer(RZG); // the first of the two offices, where nothing is owed
    expect((await studentRecord(old.id))!.holds).toEqual({ child: false, family: true });
    expect(await actions.saveRecordAction(old.id, "health", await health(child))).toEqual(elsewhere);

    officer(RLC); // the last one; the younger sibling is at Raiz Global
    expect((await studentRecord(now.id))!.holds).toEqual({ child: true, family: false });
    expect(await actions.saveRecordAction(now.id, "health", await health(child))).toEqual({ ok: true });
    expect(await unlockAction("enrolment", "father", now.id)).toEqual(familyElsewhere);
    const before = await written(child);
    const { villaDetails } = await familyRow(child);
    await withActor(OFFICER, "test", (tx) =>
      tx.update(enrolment).set({ transportOptIn: false, pickupPoint: null }).where(eq(enrolment.id, now.id)),
    );
    const moved = await school(child, now.areaId!, "Villa 99");
    expect(await actions.saveRecordAction(now.id, "school", moved)).toMatchObject({
      ok: false,
      error: { code: "not_allowed", fields: { villaDetails: FAMILY_ELSEWHERE } },
    });
    expect(await written(child)).toEqual(before);
    // the same section with the home as it is changes only the child's own
    const same = await school(child, now.areaId!, villaDetails!);
    expect(await actions.saveRecordAction(now.id, "school", same)).toEqual({ ok: true });
  });
});
