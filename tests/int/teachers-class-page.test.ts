import "./setup";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { enrolment, guardian, student } from "@/lib/db/schema";
import { classPage } from "@/lib/db/teachers/class";
import { withActor } from "@/lib/db/with-actor";
import { cleanBooks, pupil, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { cleanStaff, dropLogins, teacherAt } from "./staff";

// Stage 2 task 5.3: what My class (T6) reads.
const DAY = "2027-10-25";
let a: TestBooks;
let divisionId: string;
let login: string;
const students: string[] = [];

type Parent = { name: string; mobile?: string };
/** A pupil of the class, with these parents on record and these words under Conditions. */
async function inClass(
  name: string,
  over: { father?: Parent; mother?: Parent; conditions?: string; status?: "enrolled" | "approved" } = {},
) {
  const id = await pupil(a.id, name, await yearAt(a.id));
  await withActor(SUPER, "test", async (tx) => {
    const [{ studentId }] = await tx
      .update(enrolment)
      .set({ divisionId, status: over.status ?? "enrolled" })
      .where(eq(enrolment.id, id))
      .returning({ studentId: enrolment.studentId });
    students.push(studentId);
    await tx
      .update(student)
      .set({ healthConditions: over.conditions ?? null })
      .where(eq(student.id, studentId));
    for (const relation of ["father", "mother"] as const) {
      const p = over[relation];
      if (p) await tx.insert(guardian).values({ studentId, relation, fullName: p.name, mobile: p.mobile ?? null });
    }
  });
}

beforeAll(async () => {
  a = await testBooks("TCP", null);
  const teacher = await teacherAt("Noor Example", a.id);
  login = teacher.userId;
  const year = await yearAt(a.id);
  const [made] = await withActor(SUPER, "test", (tx) =>
    tx.execute<{ id: string }>(`
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select '${a.id}', '${year}', program_id, id, 'A', 20, '${teacher.person}', '2027-04-01'
      from grade where institution_id = '${a.id}' and name = 'GRADE-7' returning id`),
  );
  divisionId = made!.id;
  await inClass("Aisha Example", {
    father: { name: "Imran Example", mobile: "+971500000101" },
    mother: { name: "Sara Example", mobile: "+971500000102" },
    conditions: "NIL",
  });
  await inClass("Bilal Example", {
    father: { name: "Sami Example" },
    mother: { name: "Priya Example", mobile: "+971500000103" },
    conditions: "Asthma",
  });
  await inClass("Chitra Example", { mother: { name: "Meena Example" }, conditions: " n/a " });
  await inClass("Daniel Example", { father: { name: "John Example" }, conditions: "No" });
  await inClass("Elsa Example", { conditions: "Nothing by mouth before noon" });
  await inClass("Farah Example", { status: "approved" });
});
afterAll(async () => {
  await db().delete(guardian).where(inArray(guardian.studentId, students));
  await dropLogins([login]);
  await cleanStaff([a.id]);
  await cleanBooks([a.id]);
});

describe("classPage", () => {
  it("lists the enrolled children by name, with the parent to ring and the note", async () => {
    const page = (await classPage(divisionId, DAY))!;
    expect([page.label, page.classTeacher, page.acting]).toEqual(["Grade 7 A", "Noor Example", null]);
    expect(page.students.map((s) => [s.name, s.parent, s.mobile, s.note])).toEqual([
      ["Aisha Example", "Imran Example", "+971500000101", null],
      ["Bilal Example", "Priya Example", "+971500000103", "Asthma"],
      ["Chitra Example", "Meena Example", null, null],
      ["Daniel Example", "John Example", null, null],
      ["Elsa Example", null, null, "Nothing by mouth before noon"],
    ]);
  });

  it("reads no more of a child than the page shows", async () => {
    const [first] = (await classPage(divisionId, DAY))!.students;
    expect(Object.keys(first!).sort()).toEqual(["admissionNo", "enrolmentId", "mobile", "name", "note", "parent"]);
  });
});
