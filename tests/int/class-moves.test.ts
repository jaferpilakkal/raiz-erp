// Stage 5 task 6.1 (Y7): next year's classes, a whole class moved, and when parents and teachers see them.
import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { allocationQueue, classMove, divisionScreen, toldOfClass } from "@/lib/db/divisions";
import { db } from "@/lib/db/client";
import { receiptFacts } from "@/lib/db/documents";
import { childPage } from "@/lib/db/family/child";
import { familyYears } from "@/lib/db/family/children";
import { myClasses } from "@/lib/db/teachers/classes";
import { division, document, enrolment, feePlan, feePlanLine, payment, reRegistration, student } from "@/lib/db/schema";
import { formatClass } from "@/lib/format";
import { allocateDivision, createDivision } from "@/lib/workflows/divisions";
import { notComing } from "@/lib/workflows/reregistration";
import { pupil, SUPER } from "./books";
import type { Child } from "./family-portal";
import { code, dropDivisions, gradeId, OFFICER, RLC, RZG, YEAR } from "./forms";
import { DAY, nextYear, START } from "./next-year";
import { clock } from "./riders";
import { dropLogins, teacherAt } from "./staff";
import { authUserFor } from "./users";

const TAG = `s5cls-${Date.now()}`;
const y = nextYear(TAG);
const coordinator = authUserFor(OFFICER, "academic_coordinator", RLC);
const NEXT = "2028-2029";

const mine: string[] = []; // this year's divisions; next year's go with `y.cleanup`
let teacher: Awaited<ReturnType<typeof teacherAt>>;
/** Class ids: A is this year's Grade 7 class and B its Grade 6; the rest are next year's. */
let A: string, B: string, g7: string, g8: string, g8x: string;
/** Two approved for Grade 8, one with a class, one waiting, one silent, one staying, one leaving; a Grade 6 child. */
let a: Child, b: Child, c: Child, d: Child, e: Child, f: Child, g: Child, h: Child;

const nameOf = (tag: string) => `${tag}-${TAG.slice(-6)}`;
const label = (grade: string, tag: string) => formatClass(grade, nameOf(tag));

async function newClass(tag: string, grade: string, academicYearId: string, classTeacherId?: string) {
  const gid = await gradeId(grade);
  const r = await createDivision(SUPER, {
    institutionId: RLC,
    academicYearId,
    gradeId: gid,
    name: nameOf(tag),
    capacity: 30,
    classTeacherId,
  });
  expect(code(r)).toBe("ok");
  const [made] = await db()
    .select({ id: division.id })
    .from(division)
    .where(
      and(eq(division.name, nameOf(tag)), eq(division.academicYearId, academicYearId), isNull(division.removedAt)),
    );
  return made!.id;
}
const allocate = async (divisionId: string, ids: string[]) =>
  expect(code(await allocateDivision(OFFICER, { divisionId, enrolment: ids }))).toBe("ok");
const nextIds = async (...cs: Child[]) => Promise.all(cs.map(async (x) => (await y.nextPlace(x))!.id));
const thisYear = async (...cs: Child[]) =>
  (await Promise.all(cs.map((x) => y.place(x)))).map(({ divisionId, status, gradeId: grade }) => ({
    divisionId,
    status,
    grade,
  }));
const move = (toId: string) => classMove(coordinator, { institutionId: RLC, fromId: A, toId }, DAY);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  clock(DAY);
  await y.setup();
  teacher = await teacherAt(`Fictional Teacher ${TAG}`, RLC);
  [a, b, c, d, e, f, g] = [
    await y.child("Amal"),
    await y.child("Basil"),
    await y.child("Carmen"),
    await y.child("Dana"),
    await y.child("Emil"),
    await y.child("Farah"),
    await y.child("Gael"),
  ];
  h = await y.child("Hadi", { gradeId: await gradeId("GRADE-6") });
  A = await newClass("A", "GRADE-7", YEAR, teacher.person);
  B = await newClass("B", "GRADE-6", YEAR);
  mine.push(A, B);
  await allocate(
    A,
    [a, b, c, d, e, f, g].map((x) => x.enrolmentId),
  );
  await allocate(B, [h.enrolmentId]);

  g7 = await newClass("N7", "GRADE-7", y.next[RLC]!);
  g8 = await newClass("N8", "GRADE-8", y.next[RLC]!, teacher.person);
  g8x = await newClass("X8", "GRADE-8", y.next[RLC]!);

  await y.ask(f);
  await db()
    .update(reRegistration)
    .set({ staysAt: new Date(), staysBy: OFFICER })
    .where(eq(reRegistration.studentId, f.studentId));
  for (const [x, who] of [
    [a, "Amal"],
    [b, "Basil"],
    [c, "Carmen"],
    [f, "Farah"],
    [h, "Hadi"],
  ] as const)
    await y.approve(await y.answer(x, who));
  await y.answer(d, "Dana");
  await y.ask(g);
  expect(code(await notComing({ userId: OFFICER }, { enrolmentId: g.enrolmentId, reason: "Moving" }, DAY))).toBe("ok");
  await allocate(g8x, await nextIds(c));
}, 120_000);

afterAll(async () => {
  vi.useRealTimers();
  await y.cleanup();
  await dropDivisions(mine);
  if (!teacher) return;
  await dropLogins([teacher.userId]);
  await db().execute(sql`delete from staff_employment where staff_id = ${teacher.person}`);
  await db().execute(sql`delete from staff_member where id = ${teacher.person}`);
}, 120_000);

describe("Move a whole class (Y7)", () => {
  it("counts everyone, and moves only the approved without a class", async () => {
    const to8 = (await move(g8))!;
    expect(to8.total).toBe(7);
    expect(to8.lines).toEqual([
      { why: "moves", label: "Approved for Grade 8: they move now", count: 2 },
      { why: "has_class", label: "Has a class already", count: 1 },
      { why: "waits", label: "Answered, not approved yet", count: 1 },
      { why: "not_answered", label: "Not answered yet", count: 1 },
      { why: "stays", label: "Stays in Grade 7", count: 1 },
      { why: "not_coming_back", label: "Not coming back", count: 1 },
    ]);
    expect([...to8.moving].sort()).toEqual((await nextIds(a, b)).sort());

    const to7 = (await move(g7))!;
    expect(to7.lines).toEqual([
      { why: "moves", label: "Approved for Grade 7: they move now", count: 1 },
      { why: "other_grade", label: "Goes to Grade 8", count: 5 },
      { why: "not_coming_back", label: "Not coming back", count: 1 },
    ]);
    expect(to7.moving).toEqual(await nextIds(f));

    const before = [await thisYear(a, b, c, d, e, f, g), await y.nextPlace(c), await y.nextPlace(f)];
    await allocate(g8, to8.moving);
    for (const id of to8.moving) {
      const [row] = await db().select().from(enrolment).where(eq(enrolment.id, id));
      expect(row).toMatchObject({ divisionId: g8, status: "enrolled" });
      const cards = await db()
        .select({ kind: document.kind, version: document.version })
        .from(document)
        .where(and(eq(document.enrolmentId, id), inArray(document.kind, ["id_card", "ot_card"])));
      expect(cards.sort((x, z) => x.kind.localeCompare(z.kind))).toEqual([
        { kind: "id_card", version: 1 },
        { kind: "ot_card", version: 1 },
      ]);
    }
    expect([await thisYear(a, b, c, d, e, f, g), await y.nextPlace(c), await y.nextPlace(f)]).toEqual(before);
    expect(await y.nextPlace(d)).toBeUndefined();
  });

  it("offers KG 2 of Raiz Global to Raiz Learning Centre, and no other class of theirs", async () => {
    const kg2 = await y.child("Reem", { institutionId: RZG, gradeId: await gradeId("KG-2"), dob: "2021-05-01" });
    const kg1 = await y.child("Ziad", { institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    const kg2Class = (await y.p.allocate(kg2)).divisionId;
    const kg1Class = (await y.p.allocate(kg1)).divisionId;
    await y.approve(await y.answer(kg2, "Reem"));
    const g1 = await newClass("N1", "GRADE-1", y.next[RLC]!);
    const r = (await classMove(coordinator, { institutionId: RLC, fromId: kg2Class, toId: g1 }, DAY))!;
    expect(r.classes.find((x) => x.id === kg2Class)).toMatchObject({ own: false, institution: "Raiz Global" });
    expect(r.classes.map((x) => x.id)).not.toContain(kg1Class);
    expect(r.lines).toEqual([{ why: "moves", label: "Approved for Grade 1: they move now", count: 1 }]);
    expect(r.moving).toEqual(await nextIds(kg2));
    expect(await classMove(authUserFor(OFFICER, "academic_coordinator", RZG), { institutionId: RLC }, DAY)).toBeNull();
  });

  it("shows next year's classes with where their children come from, this year's without", async () => {
    await allocate(g7, await nextIds(h, f));
    const page = await divisionScreen(coordinator, { institutionId: RLC, gradeId: "all", year: NEXT });
    expect(page.divisions.every((x) => x.year === NEXT)).toBe(true);
    expect(page.movesClasses).toBe(true);
    const of = (id: string) => ({
      from: page.from!.get(id),
      allocated: page.divisions.find((x) => x.id === id)!.allocated,
    });
    expect(of(g8)).toEqual({ from: label("GRADE-7", "A"), allocated: 2 });
    expect(of(g8x)).toEqual({ from: label("GRADE-7", "A"), allocated: 1 });
    expect(of(g7)).toEqual({ from: `${label("GRADE-6", "B")}, and 1 who stays`, allocated: 2 });

    const now = await divisionScreen(coordinator, { institutionId: RLC, gradeId: "all" });
    expect(now).toMatchObject({ from: null, movesClasses: false });
    expect(now.divisions.find((x) => x.id === A)!.allocated).toBe(7);
    expect(now.divisions.map((x) => x.id)).not.toContain(g8);
  });

  it("has a child approved later waiting under next year's Allocation only", async () => {
    await y.approve((await y.formOf(d)).id);
    const [id] = await nextIds(d);
    const queue = await allocationQueue(coordinator, { year: NEXT });
    expect(queue.rows.find((r) => r.id === id)!.divisions.map((x) => x.id).sort()).toEqual([g8, g8x].sort()); // prettier-ignore
    expect((await allocationQueue(coordinator)).rows.map((r) => r.id)).not.toContain(id);
  });

  it("keeps one class a teacher and year, each in its own year", async () => {
    const second = await createDivision(SUPER, {
      institutionId: RLC,
      academicYearId: y.next[RLC]!,
      gradeId: await gradeId("GRADE-8"),
      name: nameOf("Y8"),
      capacity: 30,
      classTeacherId: teacher.person,
    });
    expect(code(second)).toBe("teacher_busy");
    const me = authUserFor(teacher.userId, "teacher", RLC);
    expect((await myClasses(me, DAY)).map((x) => x.id)).toEqual([A]);
    expect((await myClasses(me, START)).map((x) => x.id)).toEqual([g8]);
  });

  it("shows parents the new class and its cards from the first day", async () => {
    const [id] = await nextIds(a);
    const EVE = "2028-03-31";
    const classOn = async (day: string) =>
      (await familyYears(a.familyId, day)).find((r) => r.enrolmentId === id)!.divisionId;
    const labels = async (day: string) =>
      (await childPage({ familyId: a.familyId }, id!, day))!.documents.map((x) => x.label);
    expect([await classOn(DAY), await classOn(EVE), await classOn(START)]).toEqual([null, null, g8]);
    expect(await labels(EVE)).toEqual(["Admission letter"]);
    expect(await labels(START)).toEqual(["Admission letter", "ID card", "OT card"]);
  });

  it("prints next year's class on a receipt from the first day only", async () => {
    const [id] = await nextIds(a);
    await y.p.pay({ ...a, enrolmentId: id! }, 100);
    const [paid] = await db().select({ id: payment.id }).from(payment).where(eq(payment.enrolmentId, id!));
    const printed = async () => (await receiptFacts(db(), paid!.id)).student.divisionName;
    expect(await printed()).toBeNull();
    clock(START);
    try {
      expect(await printed()).toBe(nameOf("N8"));
    } finally {
      clock(DAY);
    }
  });

  it("tells no parent of a child at school this year, and tells a new child's", async () => {
    const [old] = await nextIds(a);
    const fresh = await pupil(RLC, `Fictional New ${TAG}`, y.next[RLC]);
    try {
      expect(await toldOfClass([old!, fresh], DAY)).toEqual([fresh]);
    } finally {
      const [row] = await db().select().from(enrolment).where(eq(enrolment.id, fresh));
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(enrolment).where(eq(enrolment.id, fresh));
        await tx.delete(feePlanLine).where(eq(feePlanLine.feePlanId, row!.feePlanId));
        await tx.delete(feePlan).where(eq(feePlan.id, row!.feePlanId));
        await tx.delete(student).where(eq(student.id, row!.studentId));
      });
    }
  });
});
