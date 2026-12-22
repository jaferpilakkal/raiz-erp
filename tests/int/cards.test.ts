import "./setup";
import { rolesFor } from "./users";
import { and, asc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { division, document, enrolment, student } from "@/lib/db/schema";
import type { Role } from "@/lib/authz";
import { CARD_TEMPLATE, type CardSnapshot } from "@/lib/documents/cards";
import { cardsPdf, readDivisionCards } from "@/lib/documents/read";
import { refreshDocuments } from "@/lib/documents/refresh";
import { activityLog } from "@/lib/db/review";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { saveAreas, savePrograms } from "@/lib/workflows/masters";
import { saveStudentPhoto } from "@/lib/workflows/students";
import { areaId, fixtures, gradeId, JUNIOR, OFFICER, RLC, RZG, YEAR, dropDivisions } from "./forms";

// Storage in memory: CI's check job has no Storage key; the real private bucket is exercised by e2e.
const { storage } = vi.hoisted(() => ({ storage: new Map<string, Buffer>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
        download: async (path: string) => {
          const b = storage.get(`${bucket}/${path}`);
          return b ? { data: new Blob([new Uint8Array(b)]), error: null } : { data: null, error: new Error("none") };
        },
      }),
    },
  }),
}));

const TAG = `m8card-${Date.now()}`;
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const OMAR_2026 = "66666666-6666-4666-8666-666666666601"; // seed: carried over, enrolled last year, no documents
const f = fixtures(TAG);
const divisions: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments and their documents first: they reference the divisions
  if (divisions.length) await dropDivisions(divisions);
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
async function approvedEnrolment(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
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
      expect(id.map((x) => [x.version, x.reason, x.templateVersion])).toEqual([[1, "allocation", CARD_TEMPLATE]]);
      expect(ot.map((x) => [x.version, x.reason, x.templateVersion])).toEqual([[1, "allocation", CARD_TEMPLATE]]);
      expect(card(id[0])).toMatchObject({ header: "Raiz Learning Centre · 2027–2028", photo: null });
      // the QR of both cards (the owner, 8 Dec 2026): the form gave neither parent a mobile, so none is in it
      expect(card(id[0]).qr).toBe(
        [
          `Name: ${value(id[0], "Name")}`,
          `Admission no.: ${e.no}`,
          `Class: GRADE-7 · ${d.name}`,
          "Father: Fictional Father",
          "Mother: Fictional Mother",
        ].join("\n"),
      );
      expect(value(id[0], "Admission no.")).toBe(e.no);
      expect(value(id[0], "Grade · division")).toBe(`GRADE-7 · ${d.name}`);
      expect(card(ot[0]).rows.map((r) => [r.label, r.value])).toEqual([
        ["Student", value(id[0], "Name")],
        ["Class", `GRADE-7 · ${d.name}`],
        ["Parent", "Fictional Father"],
        ["Area", "Baniyas"],
      ]);
      expect(card(ot[0]).qr).toBe(card(id[0]).qr);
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

describe("the application's Activity log names each document by its kind", () => {
  it("shows the cards as cards, not as letters", async () => {
    const a = await approvedEnrolment();
    const d = await newDivision();
    expect(await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] })).toMatchObject({ ok: true });
    const titles = (await activityLog(a.applicationId!)).map((e) => e.title);
    expect(titles).toEqual(
      expect.arrayContaining(["Letter v1 generated", "ID card v1 generated", "OT card v1 generated"]),
    );
    expect(titles.filter((t) => t?.startsWith("Letter"))).toEqual(["Letter v1 generated"]);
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
    const rename = (name: string) => savePrograms(ADMIN, { institutionId: RLC, grade: { [g7]: name } });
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

  it("an area renamed re-versions only the enrolments that have it: the other institution's of one name has none", async () => {
    const a = await approvedEnrolment();
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] });
    const rename = (institutionId: string, id: string, name: string) =>
      saveAreas(ADMIN, { institutionId, name: { [id]: name } });
    const count = async () => (await versions(a.id, "ot_card")).length;
    for (const [institutionId, name, after] of [
      [RZG, "Baniyas", 1], // the same name, the other institution's (Codex on #290)
      [RLC, "Al Wathba", 1], // this institution's, another child's area
      [RLC, "Baniyas", 2],
    ] as const) {
      const id = await areaId(name, institutionId);
      try {
        expect(await rename(institutionId, id, `${name} Example`)).toEqual({ ok: true });
        expect(await count()).toBe(after);
      } finally {
        await rename(institutionId, id, name);
      }
    }
  });

  it("a carried-over pupil without documents gets none from a refresh (letters are born at approval only)", async () => {
    const [e] = await db().select().from(enrolment).where(eq(enrolment.studentId, OMAR_2026));
    await withActor(ADMIN, "unlock", (tx) => refreshDocuments(tx, e.id));
    expect(await db().select().from(document).where(eq(document.enrolmentId, e.id))).toEqual([]);
  });
});

describe("the photo arrives (requirements §4.9; the upload control comes with M9)", () => {
  const png = (colour: string) =>
    sharp({ create: { width: 300, height: 360, channels: 3, background: colour } })
      .png()
      .toBuffer();
  const photoOf = async (id: string) =>
    (await db().select({ p: student.photoPath }).from(student).where(eq(student.id, id)))[0].p;

  it("a card made without a photo regenerates to v2 with it; the letter too, the OT card not; v1 is kept", async () => {
    const a = await approvedEnrolment();
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] });
    const [[id1], [letter1]] = [await versions(a.id, "id_card"), await versions(a.id, "admission_letter")];
    expect(card(id1).photo).toBeNull(); // the placeholder

    expect(await saveStudentPhoto(ADMIN, { studentId: a.studentId, institutionId: RLC }, await png("#456"))).toEqual({
      ok: true,
    });
    const path = await photoOf(a.studentId);
    expect(path).toMatch(new RegExp(`^students/${a.studentId}/photo-[0-9a-f]{12}\\.jpg$`));
    expect(storage.has(`photos/${path}`)).toBe(true);
    const [id, ot, letters] = [
      await versions(a.id, "id_card"),
      await versions(a.id, "ot_card"),
      await versions(a.id, "admission_letter"),
    ];
    expect(id.map((x) => [x.version, x.reason])).toEqual([
      [1, "allocation"],
      [2, "photo"],
    ]);
    expect(card(id[1]).photo).toBe(path);
    expect(id[0]).toEqual(id1);
    expect(letters.map((x) => [x.version, x.reason])).toEqual([
      [1, "approval"],
      [2, "photo"],
    ]);
    expect((letters[1].snapshot as { photo: string }).photo).toBe(path);
    expect(letters[0]).toEqual(letter1);
    expect(ot.map((x) => x.version)).toEqual([1]); // the OT card prints no photo

    expect(await saveStudentPhoto(ADMIN, { studentId: a.studentId, institutionId: RLC }, await png("#456"))).toEqual({
      ok: true,
    }); // the same photo
    expect((await versions(a.id, "id_card")).length).toBe(2);
  });

  it("refuses a file that is not an image, and an unknown student, and writes nothing", async () => {
    const a = await approvedEnrolment();
    const r = await saveStudentPhoto(
      ADMIN,
      { studentId: a.studentId, institutionId: RLC },
      Buffer.from("not an image"),
    );
    expect(r).toEqual({
      ok: false,
      error: { code: "not_an_image", message: "The photo must be a JPEG, PNG or WebP image." },
    });
    expect(await photoOf(a.studentId)).toBeNull();
    expect((await versions(a.id, "admission_letter")).length).toBe(1);
    expect(
      await saveStudentPhoto(ADMIN, { studentId: crypto.randomUUID(), institutionId: RLC }, await png("#456")),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("printing a division's cards (screen 9): document.read in its institution, roll order, current versions", () => {
  const staff = (role: Role, institutionIds: string[], isActive = true) => ({
    id: OFFICER,
    ...rolesFor(role, institutionIds),
    isActive,
    institutionIds,
  });

  it("gives the centre's staff and the super admin each student's current card in roll order; others nothing", async () => {
    const [zed, amy, max] = [
      await approvedEnrolment({ studentName: `${TAG} Zed` }),
      await approvedEnrolment({ studentName: `${TAG} Amy` }),
      await approvedEnrolment({ studentName: `${TAG} Max` }),
    ];
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [zed.id, amy.id, max.id] });
    await saveStudentPhoto(
      ADMIN,
      { studentId: max.studentId, institutionId: RLC },
      await sharp({ create: { width: 30, height: 36, channels: 3, background: "#789" } })
        .png()
        .toBuffer(),
    );

    const sheet = await readDivisionCards(staff("academic_coordinator", [RLC]), d.id, "id_card");
    expect(sheet?.name).toBe(d.name);
    expect(sheet?.cards.map((c) => c.snapshot.rows[0].value)).toEqual([`${TAG} Amy`, `${TAG} Max`, `${TAG} Zed`]);
    expect(sheet?.cards.map((c) => c.snapshot.photo === null)).toEqual([true, false, true]); // Max's v2, not v1
    expect((await readDivisionCards(staff("academic_coordinator", [RLC]), d.id, "ot_card"))?.cards).toHaveLength(3);

    const read = async (u: ReturnType<typeof staff>, id = d.id) =>
      (await readDivisionCards(u, id, "id_card"))?.cards.length ?? null;
    expect(await read(staff("admission_officer", [RLC]))).toBe(3);
    expect(await read(staff("super_admin", []))).toBe(3);
    expect(await read(staff("academic_coordinator", [RZG]))).toBeNull();
    expect(await read(staff("admission_officer", [RZG]))).toBeNull();
    expect(await read(staff("academic_coordinator", [RLC], false))).toBeNull();
    expect(await read(staff("super_admin", []), "not-a-uuid")).toBeNull();
    expect(await read(staff("super_admin", []), crypto.randomUUID())).toBeNull();

    const pdf = await cardsPdf(sheet!.cards, "ID cards");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(3); // one card to a page (the owner, 8 Dec 2026)
  });

  it("renders a card only with the template it was made with", async () => {
    const snapshot = { header: "x", rows: [], qr: "RZ-2024-118", footer: "y" };
    await expect(cardsPdf([{ snapshot, templateVersion: "card-0" }], "x")).rejects.toThrow(
      "No renderer for template card-0",
    );
  });
});
