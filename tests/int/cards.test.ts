import "./setup";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { division, document, enrolment, grade } from "@/lib/db/schema";
import type { CardSnapshot } from "@/lib/documents/cards";
import { refreshDocuments } from "@/lib/documents/refresh";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { saveGrades } from "@/lib/workflows/masters";
import { fixtures, gradeId, JUNIOR, OFFICER, RLC, YEAR } from "./forms";

const TAG = `m8card-${Date.now()}`;
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const OMAR_2026 = "66666666-6666-4666-8666-666666666601"; // seed: carried over, enrolled last year, no documents
const f = fixtures(TAG);
const divisions: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments and their documents first: they reference the divisions
  if (divisions.length) await db().delete(division).where(inArray(division.id, divisions));
});

type Kind = "admission_letter" | "id_card" | "ot_card";
const versions = (enrolmentId: string, kind: Kind) =>
  db()
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, enrolmentId), eq(document.kind, kind)))
    .orderBy(asc(document.version));
const card = (d: { snapshot: unknown }) => d.snapshot as CardSnapshot;
const value = (d: { snapshot: unknown }, label: string) => card(d).rows.find((r) => r.label === label)?.value;
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];

/** A GRADE-7 division at Raiz Learning Centre this year, made directly (the workflow has its own tests). */
async function newDivision() {
  const g = await gradeId("GRADE-7");
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: g,
      name: `${TAG}-${divisions.length}`,
      capacity: 25,
    })
    .returning();
  divisions.push(d.id);
  return d;
}

/** A form submitted, confirmed and approved: its enrolment is Approved, with letter v1 and no cards yet. */
async function approvedEnrolment() {
  const id = await f.submit();
  const no = await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return { ...e, no };
}

describe("cards are generated on allocation (roadmap M8)", () => {
  it("both cards v1 exist the instant allocation commits, printing the division; the letter is untouched", async () => {
    const [a, b] = [await approvedEnrolment(), await approvedEnrolment()];
    expect(await versions(a.id, "id_card")).toEqual([]);
    const d = await newDivision();
    expect(await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id, b.id] })).toMatchObject({ ok: true });

    for (const e of [a, b]) {
      const [id, ot, letters] = [
        await versions(e.id, "id_card"),
        await versions(e.id, "ot_card"),
        await versions(e.id, "admission_letter"),
      ];
      expect(id.map((x) => [x.version, x.reason, x.templateVersion])).toEqual([[1, "allocation", "card-1"]]);
      expect(ot.map((x) => [x.version, x.reason, x.templateVersion])).toEqual([[1, "allocation", "card-1"]]);
      expect(card(id[0])).toMatchObject({ header: "Raiz Learning Centre · 2027–2028", photo: null, qr: e.no });
      expect(value(id[0], "Admission no.")).toBe(e.no);
      expect(value(id[0], "Grade · division")).toBe(`GRADE-7 · ${d.name}`);
      expect(card(ot[0]).rows.map((r) => [r.label, r.value])).toEqual([
        ["Student", value(id[0], "Name")],
        ["Class", `GRADE-7 · ${d.name}`],
        ["Parent", "Fictional Father"],
        ["Area", "Baniyas"],
      ]);
      expect(card(ot[0]).qr).toBe(e.no);
      expect(letters.map((x) => x.version)).toEqual([1]); // the letter does not print the division
    }
  });

  it("a failure while writing a card rolls the whole allocation back", async () => {
    const a = await approvedEnrolment();
    const d = await newDivision();
    const fn = `m8_fail_${Date.now()}`;
    await db().execute(
      sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin
        raise exception 'injected failure'; end $$`),
    );
    await db().execute(
      sql.raw(
        `create trigger ${fn} before insert on document for each row when (new.kind = 'ot_card') execute function ${fn}()`,
      ),
    );
    try {
      await expect(allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] })).rejects.toThrow();
    } finally {
      await db().execute(sql.raw(`drop trigger ${fn} on document`));
      await db().execute(sql.raw(`drop function ${fn}()`));
    }
    expect(await enrolmentRow(a.id)).toMatchObject({ status: "approved", divisionId: null });
    expect(await versions(a.id, "id_card")).toEqual([]); // written before the failure, rolled back with it
  });
});

describe("a printed change is a new card version; old versions are kept (ADR-008)", () => {
  it("renaming the grade gives each card v2 and keeps v1; an unchanged refresh writes nothing", async () => {
    const a = await approvedEnrolment();
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] });
    const [[id1], [ot1]] = [await versions(a.id, "id_card"), await versions(a.id, "ot_card")];

    await withActor(ADMIN, "unlock", (tx) => refreshDocuments(tx, a.id));
    expect((await versions(a.id, "id_card")).length).toBe(1);

    const g7 = await gradeId("GRADE-7");
    const [{ sequence }] = await db().select().from(grade).where(eq(grade.id, g7));
    const rename = (name: string) =>
      saveGrades(ADMIN, { programId: JUNIOR, name: { [g7]: name }, sequence: { [g7]: sequence } });
    try {
      expect(await rename("GRADE-7X")).toEqual({ ok: true });
      const [id, ot] = [await versions(a.id, "id_card"), await versions(a.id, "ot_card")];
      expect(id.map((x) => [x.version, x.reason])).toEqual([
        [1, "allocation"],
        [2, "change"],
      ]);
      expect(value(id[1], "Grade · division")).toBe(`GRADE-7X · ${d.name}`);
      expect(value(ot[1], "Class")).toBe(`GRADE-7X · ${d.name}`);
      expect(id[0]).toEqual(id1); // v1 exactly as it was
      expect(ot[0]).toEqual(ot1);
    } finally {
      await rename("GRADE-7");
    }
  });

  it("a carried-over pupil without documents gets none from a refresh (letters are born at approval only)", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.studentId, OMAR_2026));
    await withActor(ADMIN, "unlock", (tx) => refreshDocuments(tx, e.id));
    expect(await db().select().from(document).where(eq(document.enrolmentId, e.id))).toEqual([]);
  });
});
