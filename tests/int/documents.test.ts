import "./setup";
import { rolesFor } from "./users";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import {
  academicYear,
  document,
  enrolment,
  feeChangeNote,
  feePlan,
  feePlanLine,
  family,
  feeType,
  payment,
  institution,
  program,
  student,
  termEntry,
} from "@/lib/db/schema";
import { refreshDocuments } from "@/lib/documents/refresh";
import type { Role } from "@/lib/authz";
import { LETTER_TEMPLATE, splitFees, type LetterSnapshot } from "@/lib/documents/letter";
import { letterFileName, letterPdf, readDocument } from "@/lib/documents/read";
import { feeLinesInput, discountInput } from "@/lib/validators/collection";
import { recordInputs } from "@/lib/validators/students";
import { approveApplication } from "@/lib/workflows/approve";
import { correctApplication } from "@/lib/workflows/correct";
import { saveOfficerDiscount } from "@/lib/workflows/fees";
import { saveDiscount, saveFeeLines } from "@/lib/workflows/collection/fees";
import { saveStudentSection } from "@/lib/workflows/students";
import { pgError } from "@/lib/workflows/form";
import { saveAcademicYears, saveInstitution, savePrograms } from "@/lib/workflows/masters";
import { setSiblingVerdict } from "@/lib/workflows/review";
import { activityLog } from "@/lib/db/review";
import { monthAt } from "@/lib/fees/terms";
import { BUDS, code, fixtures, gradeId, JUNIOR, OFFICER, OLD_YEAR, RLC, row, RZG, view, YEAR } from "./forms";
import { cancelPayment, insertPayment } from "./money";
import { frozenPlan } from "@/tests/factories";
import { newFamily } from "./family";

// Storage in memory: CI's check job has no Storage key; the real private buckets are exercised by e2e.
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

const familyVersion = async (id: string) =>
  (await db().select({ v: family.version }).from(family).where(eq(family.id, id)))[0]!.v;

const TAG = `m6doc-${Date.now()}`;
const f = fixtures(TAG);
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
/** The billed months the seed's 2027–2028 has, as Masters posts them: every save of a year sends its months. */
const MONTHS = {
  billed: { [YEAR]: [4, 5, 6, 9, 10, 11, 12, 13, 14, 15].map((m) => monthAt(m - 4, "2027-04")).join() },
  term2: { [YEAR]: "2027-09" },
  term3: { [YEAR]: "2028-01" },
};
const paid: string[] = []; // receipt numbers of the payments this file inserted
const extraPlans: string[] = []; // plans made directly by a test, deleted after the enrolments that use them
afterAll(async () => {
  // money rows are insert-only (a trigger), so this file's own fictional payments go with the triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const mine = tx.select({ id: payment.id }).from(payment).where(inArray(payment.receiptNo, paid));
    await tx.delete(termEntry).where(inArray(termEntry.paymentId, mine));
    await tx.delete(payment).where(inArray(payment.receiptNo, paid));
  });
  await f.cleanup();
  if (extraPlans.length) await db().delete(feePlan).where(inArray(feePlan.id, extraPlans));
});

/** The letter versions of a form's enrolment, oldest first. */
const letters = async (id: string) =>
  db()
    .select({
      id: document.id,
      version: document.version,
      reason: document.reason,
      hash: document.contentHash,
      template: document.templateVersion,
      snapshot: document.snapshot,
    })
    .from(document)
    .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
    .where(and(eq(enrolment.applicationId, id), eq(document.kind, "admission_letter")))
    .orderBy(asc(document.version));
const snap = (d: { snapshot: unknown }) => d.snapshot as LetterSnapshot;
const printed = (s: LetterSnapshot, label: string) => s.sections.flatMap((x) => x.rows).find((r) => r.label === label);

async function approved(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  await f.confirm(id);
  expect(code(await approveApplication(OFFICER, id))).toBe("ok");
  return id;
}
const COLLECTOR: AuthUser = {
  id: ADMIN,
  ...rolesFor("admission_officer", [RLC, RZG]),
  isActive: true,
  institutionIds: [RLC, RZG],
};
const enrolmentOf = async (id: string) =>
  (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0]!;
const planVersion = async (e: { feePlanId: string }) =>
  (await db().select({ v: feePlan.version }).from(feePlan).where(eq(feePlan.id, e.feePlanId)))[0]!.v;
/** F2's fee lines as the accountant saves them: the amount of each fee type typed over (keys are fee type ids). */
async function setAmounts(id: string, typed: Record<string, number>, reason = "") {
  const e = await enrolmentOf(id);
  const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
  const rows = lines
    .filter((l) => l.feeTypeId && l.feeTypeId in typed)
    .map((l) => ({ id: l.id, amount: typed[l.feeTypeId!] }));
  return saveFeeLines(
    COLLECTOR,
    feeLinesInput.parse({ enrolmentId: e.id, version: await planVersion(e), rows, reason }),
    "2027-04-10",
  );
}
const discountOf = async (id: string, d: { name: string | null; percent: number; flat: number }, reason = "") => {
  const e = await enrolmentOf(id);
  return saveDiscount(
    COLLECTOR,
    discountInput.parse({ enrolmentId: e.id, version: await planVersion(e), ...d, name: d.name ?? "", reason }),
  );
};
const ok = (r: { ok: boolean }) => (r.ok ? "ok" : "refused");
/** A payment the enrolment holds, inserted directly (as the M12 tests do); `cancelled` makes it a cancelled one. */
async function pay(id: string, cancelled = false) {
  const e = await enrolmentOf(id);
  const receiptNo = `${TAG}-R${paid.length + 1}`;
  paid.push(receiptNo);
  const p = await insertPayment({
    enrolmentId: e.id,
    institutionId: e.institutionId,
    academicYearId: e.academicYearId,
    amount: 1000,
    receivedOn: "2026-01-01",
    mode: "cash",
    receiptNo,
    beforeVatFils: 95238,
    vatFils: 4762,
    createdBy: ADMIN,
  });
  if (cancelled)
    await cancelPayment(p.id, { cancelledBy: ADMIN, cancelReason: "Paid twice", creditNoteNo: `${receiptNo}-CN` });
}

let uniform: string;
let lcLetter: string; // an approved GRADE-7 form at Raiz Learning Centre
let globalLetter: string; // an approved KG-1 form at Raiz Global: other institution, program and grade
beforeAll(async () => {
  [{ id: uniform }] = await db()
    .select()
    .from(feeType)
    .where(and(eq(feeType.institutionId, RLC), eq(feeType.name, "Uniform")));
  lcLetter = await approved();
  globalLetter = await approved({ institutionId: RZG, programId: BUDS, gradeId: await gradeId("KG-1") });
});

describe("document table (data-model §3: old versions are never changed or deleted)", () => {
  it("refuses UPDATE and DELETE of a version, and a second row with the same version", async () => {
    const [v1] = await letters(lcLetter);
    const err = async (p: Promise<unknown>) =>
      p.then(
        () => "",
        (e: unknown) => String((e as Error).cause ?? e),
      );
    expect(await err(db().update(document).set({ contentHash: "x" }).where(eq(document.id, v1.id)))).toMatch(
      /versions are kept/,
    );
    expect(await err(db().delete(document).where(eq(document.id, v1.id)))).toMatch(/versions are kept/);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, lcLetter));
    const dup = db().insert(document).values({
      enrolmentId: e.id,
      kind: "admission_letter",
      version: 1,
      snapshot: {},
      contentHash: "x",
      templateVersion: "letter-1",
      reason: "change",
    });
    expect(
      await dup.then(
        () => "",
        (x: unknown) => pgError(x).constraint,
      ),
    ).toBe("document_enrolment_kind_version");
  });
});

describe("approval writes letter v1 in the same transaction (roadmap M6)", () => {
  it("v1 exists the instant approval commits, and its figures are the Fees tab's to the dirham", async () => {
    const id = await f.submit({ transportOptIn: "yes", siblingClaimed: "yes" });
    await f.confirm(id);
    expect(
      code(await setSiblingVerdict(OFFICER, id, { verdict: "verified", siblingAdmissionNo: await f.elder() })),
    ).toBe("ok");
    const version = (await view(id)).plan?.version ?? 0;
    expect(code(await saveOfficerDiscount(OFFICER, id, { version, name: "Staff child", percent: 5, flat: 100 }))).toBe(
      "ok",
    ); // before approval it is still screen 6's
    const shown = (await view(id)).result!.letter;
    expect(code(await approveApplication(OFFICER, id))).toBe("ok");

    const [v1, ...more] = await letters(id);
    expect(more).toEqual([]);
    expect(v1).toMatchObject({ version: 1, reason: "approval", template: LETTER_TEMPLATE });
    expect(snap(v1).fees).toEqual(shown);
    expect(snap(v1).fees).toEqual((await view(id)).result!.letter);
    // the wireframe's two discount lines, one per discount given
    expect(splitFees(snap(v1).fees).discounts).toEqual([
      { label: "Sibling discount", value: "10% on tuition fee" },
      { label: "Staff child discount", value: "5% + AED 100 on tuition fee" },
    ]);
    expect(printed(snap(v1), "Admission number")?.value).toBe((await row(id)).admissionNo);
    expect(printed(snap(v1), "Transportation fee / month")?.value).toBe("330");
  });

  it("a student without discounts gets no discount line", async () => {
    const [v1] = await letters(lcLetter);
    expect(splitFees(snap(v1).fees).discounts).toEqual([]);
  });

  it("a failure while writing the letter rolls the whole approval back", async () => {
    const id = await f.submit();
    await f.confirm(id);
    const fn = `m6_fail_${Date.now()}`;
    await db().execute(
      sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin
        raise exception 'injected failure'; end $$`),
    );
    await db().execute(sql.raw(`create trigger ${fn} before insert on document for each row execute function ${fn}()`));
    try {
      await expect(approveApplication(OFFICER, id)).rejects.toThrow();
    } finally {
      await db().execute(sql.raw(`drop trigger ${fn} on document`));
      await db().execute(sql.raw(`drop function ${fn}()`));
    }
    expect((await row(id)).status).toBe("submitted");
    expect(await db().select().from(enrolment).where(eq(enrolment.applicationId, id))).toEqual([]);
    expect((await view(id)).plan?.frozenAt ?? null).toBeNull();
  });
});

describe("a printed change after approval is a new version; old versions are kept", () => {
  it("uniform set to 0 behind the switch → v2 with the new figures; v1 stays exactly as it was", async () => {
    const id = await approved();
    const [v1] = await letters(id);
    expect(ok(await setAmounts(id, { [uniform]: 0 }))).toBe("ok");
    const [again, v2, ...more] = await letters(id);
    expect(more).toEqual([]);
    expect(again).toEqual(v1);
    expect(v2).toMatchObject({ version: 2, reason: "change" });
    expect(snap(v2).fees.find((l) => l.label === "Uniform fee")?.value).toBe("0");
    expect(snap(v2).fees).toEqual((await view(id)).result!.letter);
    expect(v2.hash).not.toBe(v1.hash);
  });

  it("a discount given and taken back → one version each; an unchanged save → none", async () => {
    const id = await approved();
    expect(ok(await discountOf(id, { name: "Staff child", percent: 5, flat: 0 }))).toBe("ok");
    expect(ok(await discountOf(id, { name: "Staff child", percent: 5, flat: 0 }))).toBe("ok"); // same values
    expect(ok(await setAmounts(id, {}))).toBe("ok"); // nothing typed over
    expect(ok(await discountOf(id, { name: null, percent: 0, flat: 0 }))).toBe("ok");
    const all = await letters(id);
    expect(all.map((d) => d.version)).toEqual([1, 2, 3]);
    expect(splitFees(snap(all[1]).fees).discounts).toEqual([
      { label: "Staff child discount", value: "5% on tuition fee" },
    ]);
    expect(snap(all[2]).fees).toEqual(snap(all[0]).fees);
  });
});

describe("the letter keeps its fees after the family's first payment (P2.11, M13 decision 8)", () => {
  const uniformOf = (d: { snapshot: unknown }) => snap(d).fees.find((l) => l.label === "Uniform fee")?.value;

  it("before the first payment an F2 save re-issues the letter; after it the same save writes no version", async () => {
    const id = await approved();
    expect(ok(await setAmounts(id, { [uniform]: 0 }))).toBe("ok");
    expect((await letters(id)).map((d) => uniformOf(d))).toEqual(["350", "0"]);
    await pay(id);
    expect(ok(await setAmounts(id, { [uniform]: 100 }, "Family request"))).toBe("ok");
    expect(ok(await discountOf(id, { name: "Staff child", percent: 5, flat: 0 }, "Family request"))).toBe("ok");
    const all = await letters(id);
    expect(all.map((d) => d.version)).toEqual([1, 2]); // the plan moved twice, the letter did not
    expect((await view(id)).result!.letter).not.toEqual(snap(all[1]).fees);
  });

  it("a name change after a payment writes a version whose fee section is the previous one's; a correction re-prices", async () => {
    const id = await approved();
    expect(ok(await setAmounts(id, { [uniform]: 0 }))).toBe("ok");
    await pay(id);
    expect(ok(await setAmounts(id, { [uniform]: 100 }, "Family request"))).toBe("ok");
    const e = await enrolmentOf(id);
    const [s] = await db().select().from(student).where(eq(student.id, e.studentId));
    const father = recordInputs.father.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: await familyVersion(s.familyId),
      fatherName: "Fictional Father Renamed",
    });
    expect(await saveStudentSection(OFFICER, e.id, "father", father)).toEqual({ ok: true });
    const [, v2, v3] = await letters(id);
    expect(v3).toMatchObject({ version: 3, reason: "change" });
    expect(printed(snap(v3), "Name of the father")?.value).toBe("FICTIONAL FATHER RENAMED");
    expect(snap(v3).fees).toEqual(snap(v2).fees);
    expect(printed(snap(v3), "Transportation fee / month")).toEqual(printed(snap(v2), "Transportation fee / month"));
    expect(uniformOf(v3)).toBe("0"); // the plan says 100

    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: a.admissionDate!,
      reason: "The grade was wrong", // a payment is there
    };
    const first = await correctApplication(OFFICER, id, { ...input, seen: null });
    const seen = (first as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    const v4 = (await letters(id)).at(-1)!;
    expect(v4.version).toBe(4);
    expect(snap(v4).fees).toEqual((await view(id)).result!.letter);
    expect(snap(v4).fees).not.toEqual(snap(v3).fees);
  });

  it("a payment that was cancelled counts as no payment", async () => {
    const id = await approved();
    await pay(id, true);
    expect(ok(await setAmounts(id, { [uniform]: 0 }))).toBe("ok"); // no reason needed either
    const all = await letters(id);
    expect(all.map((d) => d.version)).toEqual([1, 2]);
    expect(uniformOf(all[1])).toBe("0");
  });
});

describe("masters changes reach the letters that print them, and only those (the builder is the list)", () => {
  const count = async (id: string) => (await letters(id)).length;

  it("a field the letter does not print (trade licence) writes no version; the address does, for that institution only", async () => {
    const [rlc] = await db().select().from(institution).where(eq(institution.id, RLC));
    const save = (over: Partial<typeof rlc>) =>
      saveInstitution(ADMIN, {
        id: RLC,
        name: rlc.name,
        shortCode: rlc.shortCode,
        tradeLicenceNo: rlc.tradeLicenceNo,
        address: rlc.address,
        phone: rlc.phone?.replace("+971", ""),
        admissionNoFormat: rlc.admissionNoFormat,
        admissionNoStart: rlc.admissionNoStart,
        ...over,
      });
    const [lc, global] = [await count(lcLetter), await count(globalLetter)];
    try {
      expect(await save({ tradeLicenceNo: "TL-DEMO-9999" })).toEqual({ ok: true });
      expect(await count(lcLetter)).toBe(lc);
      expect(await save({ address: "Another Example Avenue, Abu Dhabi" })).toEqual({ ok: true });
      expect(await count(lcLetter)).toBe(lc + 1);
      expect(snap((await letters(lcLetter)).at(-1)!).institution.address).toBe("Another Example Avenue, Abu Dhabi");
      // the number prints under the address: its change is a new version too
      expect(await save({ address: "Another Example Avenue, Abu Dhabi", phone: "2 555 0199" })).toEqual({ ok: true });
      expect(snap((await letters(lcLetter)).at(-1)!).institution.phone).toBe("+971 2 555 0199");
      expect(await count(globalLetter)).toBe(global);
    } finally {
      await save({});
    }
    expect(await count(lcLetter)).toBe(lc + 3); // the address and number back is printed again
  });

  it("the year runs 1 April – 31 March (M10), and its dates print nowhere: moving them writes no version", async () => {
    const [y] = await db().select().from(academicYear).where(eq(academicYear.id, YEAR));
    expect([y.label, y.startDate, y.endDate]).toEqual(["2027-2028", "2027-04-01", "2028-03-31"]);
    const dates = (start: string, end: string) =>
      saveAcademicYears(ADMIN, {
        institutionId: RLC,
        label: { [YEAR]: y.label },
        startDate: { [YEAR]: start },
        endDate: { [YEAR]: end },
        ...MONTHS,
        open: { [YEAR]: "on" },
      });
    const before = [await count(lcLetter), await count(globalLetter)];
    try {
      expect(await dates("2027-04-05", "2028-04-30")).toEqual({ ok: true }); // the approved children's months stay in it
      expect([await count(lcLetter), await count(globalLetter)]).toEqual(before);
    } finally {
      await dates(y.startDate, y.endDate);
    }
    expect([await count(lcLetter), await count(globalLetter)]).toEqual(before);
  });

  it("renaming a grade, a program or the year is a new version for the letters that print it", async () => {
    const g7 = await gradeId("GRADE-7");
    const [{ name: progName }] = await db().select().from(program).where(eq(program.id, JUNIOR));
    const [y] = await db().select().from(academicYear).where(eq(academicYear.id, YEAR));
    const renameGrade = (name: string) => savePrograms(ADMIN, { institutionId: RLC, grade: { [g7]: name } });
    const renameProgram = (name: string) => savePrograms(ADMIN, { institutionId: RLC, name: { [JUNIOR]: name } });
    const relabel = (label: string) =>
      saveAcademicYears(ADMIN, {
        institutionId: RLC,
        label: { [YEAR]: label },
        startDate: { [YEAR]: y.startDate },
        endDate: { [YEAR]: y.endDate },
        ...MONTHS,
        open: { [YEAR]: "on" },
      });

    const [lc, global] = [await count(lcLetter), await count(globalLetter)];
    try {
      expect(await renameGrade("GRADE-7X")).toEqual({ ok: true });
      expect(printed(snap((await letters(lcLetter)).at(-1)!), "Admitted class")?.value).toBe("GRADE-7X");
      expect(await renameProgram(`${progName} X`)).toEqual({ ok: true });
      expect(await count(lcLetter)).toBe(lc + 2);
      expect(await count(globalLetter)).toBe(global); // another institution, program and grade
      expect(await relabel("2027-2029")).toEqual({ ok: true });
      expect(snap((await letters(lcLetter)).at(-1)!).title).toBe("ADMISSION FORM 2027-2029");
      expect(await count(globalLetter)).toBe(global); // its own institution's year kept its name (A7)
    } finally {
      await renameGrade("GRADE-7");
      await renameProgram(progName);
      await relabel(y.label);
    }
    expect(snap((await letters(lcLetter)).at(-1)!).title).toBe(`ADMISSION FORM ${y.label}`);
  });
});

describe("document access: document.read in the enrolment's institution (roadmap M6)", () => {
  const staff = (role: Role, institutionIds: string[], isActive = true) => ({
    id: OFFICER,
    ...rolesFor(role, institutionIds),
    isActive,
    institutionIds,
  });

  it("officers and admins of the letter's institution read it, never a coordinator (ADR-067)", async () => {
    const [v1] = await letters(lcLetter);
    const read = async (u: ReturnType<typeof staff>, id = v1.id) => (await readDocument(u, id))?.id ?? null;
    expect(await read(staff("admission_officer", [RLC]))).toBe(v1.id);
    expect(await read(staff("super_admin", []))).toBe(v1.id);
    expect(await read(staff("institution_admin", [RLC]))).toBe(v1.id);
    for (const role of ["academic_coordinator", "accountant", "hr", "teacher", "transport_coordinator"] as const)
      expect([role, await read(staff(role, [RLC]))]).toEqual([role, null]);
    // roles are per institution: an officer elsewhere does not open this one, and one who is both here does
    const both = (officerAt: string) => ({
      ...staff("academic_coordinator", [RLC]),
      grants: [
        { institutionId: RLC, role: "academic_coordinator" as const },
        { institutionId: officerAt, role: "admission_officer" as const },
      ],
      institutionIds: [RLC, officerAt],
    });
    expect(await read(both(RLC))).toBe(v1.id);
    expect(await read(both(RZG))).toBeNull();
    expect(await read(staff("admission_officer", [RZG]))).toBeNull();
    expect(await read(staff("academic_coordinator", [RZG]))).toBeNull();
    expect(await read(staff("admission_officer", [RLC], false))).toBeNull();
    expect(await read(staff("super_admin", []), "not-a-uuid")).toBeNull();
    expect(await read(staff("super_admin", []), crypto.randomUUID())).toBeNull();
  });

  it("renders the stored snapshot as a one-page PDF named after the admission number and version", async () => {
    const [v1] = await letters(lcLetter);
    const pdf = await letterPdf(snap(v1));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    expect(letterFileName(snap(v1), 1)).toBe(`admission-letter-${(await row(lcLetter)).admissionNo}-v1.pdf`);
    expect(
      letterFileName(
        { ...snap(v1), sections: [{ title: "x", rows: [{ label: "Admission number", value: 'RZ/7 "x"' }] }] },
        2,
      ),
    ).toBe("admission-letter-RZ-7-x--v2.pdf");
  });
});

describe("logo and letterhead on the institution record (screen 10, moved here from M2)", () => {
  it("a new letterhead is stored by content, printed by a new version of that institution's letters, and embedded in the PDF", async () => {
    const png = await sharp({ create: { width: 600, height: 90, channels: 3, background: "#2a5" } })
      .png()
      .toBuffer();
    const [rlc] = await db().select().from(institution).where(eq(institution.id, RLC));
    const input = {
      id: RLC,
      name: rlc.name,
      shortCode: rlc.shortCode,
      tradeLicenceNo: rlc.tradeLicenceNo,
      address: rlc.address,
      phone: rlc.phone?.replace("+971", ""),
      admissionNoFormat: rlc.admissionNoFormat,
      admissionNoStart: rlc.admissionNoStart,
    };
    const [lc, global] = [
      await letters(lcLetter).then((l) => l.length),
      await letters(globalLetter).then((l) => l.length),
    ];
    try {
      const bad = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
      expect(await saveInstitution(ADMIN, input, { letterhead: bad })).toEqual({
        ok: false,
        error: { code: "not_an_image", message: "The letterhead must be a JPEG, PNG or WebP image." },
      });

      expect(await saveInstitution(ADMIN, input, { letterhead: png })).toEqual({ ok: true });
      const [after] = await db().select().from(institution).where(eq(institution.id, RLC));
      expect(after.letterheadPath).toMatch(new RegExp(`^institutions/${RLC}/letterhead-[0-9a-f]{12}\.png$`));
      expect(storage.has(`institution-assets/${after.letterheadPath}`)).toBe(true);
      const all = await letters(lcLetter);
      expect(all).toHaveLength(lc + 1);
      expect(snap(all.at(-1)!).institution.letterhead).toBe(after.letterheadPath);
      expect(await letters(globalLetter).then((l) => l.length)).toBe(global);
      expect((await letterPdf(snap(all.at(-1)!))).toString("latin1")).toMatch(/\/Subtype\s*\/Image/);

      // the same image again is the same file: nothing printed changed, so no new version
      expect(await saveInstitution(ADMIN, input, { letterhead: png })).toEqual({ ok: true });
      expect(await letters(lcLetter).then((l) => l.length)).toBe(lc + 1);
    } finally {
      await withActor(ADMIN, "test", (tx) =>
        tx.update(institution).set({ letterheadPath: null }).where(eq(institution.id, RLC)),
      );
    }
  });
});

describe("Activity log: fee and discount changes and letter versions (M5 hand-over)", () => {
  it("shows the approval's letter and the letter each F2 fee save regenerated; the changes themselves are F2's", async () => {
    const id = await approved();
    expect(ok(await setAmounts(id, { [uniform]: 0 }))).toBe("ok");
    expect(ok(await discountOf(id, { name: "Staff child", percent: 5, flat: 100 }))).toBe("ok");
    const log = await activityLog(id);
    const titles = log.map((e) => e.title ?? e.reason);
    expect(titles).toEqual(
      expect.arrayContaining(["Letter v1 generated", "Letter v2 generated", "Letter v3 generated"]),
    );
    // after approval fee changes are F2's (its Activity, M13 decision 7), not screen 5's log: only their letters show here
    expect(titles).not.toContain("Fees changed");
    expect(titles.indexOf("Letter v1 generated")).toBeLessThan(titles.indexOf("Letter v2 generated"));
    expect(titles.indexOf("Letter v2 generated")).toBeLessThan(titles.indexOf("Letter v3 generated"));
  });
});

describe("one refresh per enrolment at a time", () => {
  /** The backend waiting on a row lock, once one does; null if none does within the time (no timer to guess). */
  async function rowLockWaiter(ms = 10_000) {
    for (const until = Date.now() + ms; Date.now() < until;) {
      const [r] = await db().execute<{ pid: number }>(
        sql`select pid from pg_locks where not granted and locktype in ('transactionid', 'tuple') limit 1`,
      );
      if (r) return r.pid;
      await new Promise((res) => setTimeout(res, 20));
    }
    return null;
  }

  it("a save after approval waits while another transaction holds the enrolment, then writes the next version", async () => {
    const id = await approved();
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    let release!: () => void;
    let locked!: () => void;
    const isLocked = new Promise<void>((r) => (locked = r));
    const holder = db().transaction(async (tx) => {
      // NO KEY UPDATE: it blocks refreshDocuments' FOR UPDATE but not the key-share lock a document insert's FK
      // check takes, so the save waits here only because of that lock
      await tx.select().from(enrolment).where(eq(enrolment.id, e.id)).for("no key update");
      locked();
      await new Promise<void>((r) => (release = r));
    });
    await isLocked;
    const save = setAmounts(id, { [uniform]: 0 });
    try {
      expect(await rowLockWaiter()).not.toBeNull();
    } finally {
      release();
      await holder;
    }
    expect(ok(await save)).toBe("ok");
    expect((await letters(id)).map((d) => d.version)).toEqual([1, 2]);
  });
});

describe("review fixes (code review, 17 Nov)", () => {
  it("an institution id that does not exist is refused before any image is stored", async () => {
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#123" } })
      .png()
      .toBuffer();
    const before = storage.size;
    const ghost = crypto.randomUUID();
    expect(
      await saveInstitution(
        ADMIN,
        {
          id: ghost,
          name: "Ghost",
          shortCode: "GHST",
          admissionNoFormat: "GHST-{YYYY}-{NNN}",
          admissionNoStart: 1,
        },
        { logo: png },
      ),
    ).toEqual({
      ok: false,
      error: { code: "not_found", message: "That institution no longer exists. Reload the page." },
    });
    expect(storage.size).toBe(before);
  });

  it("a version is rendered only with the template it was made with", async () => {
    const [v1] = await letters(lcLetter);
    await expect(letterPdf(snap(v1), "letter-0")).rejects.toThrow(/No renderer for template letter-0/);
    expect((await letterPdf(snap(v1), v1.template)).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("only the institution that changed, only years that are not over (DR-32)", () => {
  /** A pupil nobody else has, and an enrolment of theirs with its letter (made directly: approval writes only new ones). */
  const pupil = async (name: string) => {
    const [s] = await db()
      .insert(student)
      .values({
        familyId: await newFamily(),
        admissionNo: `RZ-1998-${name}-${Date.now() % 100000}`.toUpperCase(),
        fullName: `${TAG} ${name}`,
        dob: "2013-01-01",
        gender: "girl",
        mobile: "+971501111111",
      })
      .returning();
    f.students.push(s.id);
    return s;
  };
  const letterFor = async (studentId: string, academicYearId: string, institutionId = RLC) => {
    const g = await gradeId(institutionId === RLC ? "GRADE-6" : "KG-2");
    const { id, planId } = await withActor(OFFICER, "test", async (tx) => {
      const [p] = await tx
        .insert(feePlan)
        .values({ institutionId, academicYearId, gradeId: g, admissionType: "new", ...frozenPlan() })
        .returning();
      const [e] = await tx
        .insert(enrolment)
        .values({
          studentId,
          academicYearId,
          institutionId,
          programId: institutionId === RLC ? JUNIOR : BUDS,
          gradeId: g,
          status: "enrolled",
          feePlanId: p.id,
        })
        .returning();
      await refreshDocuments(tx, e.id, "approval"); // letter v1 is born only at approval
      return { id: e.id, planId: p.id };
    });
    extraPlans.push(planId);
    return id;
  };
  const versionsOf = (id: string) =>
    db().select().from(document).where(eq(document.enrolmentId, id)).orderBy(asc(document.version));
  const year2026 = async (institutionId: string) =>
    (
      await db()
        .select({ id: academicYear.id })
        .from(academicYear)
        .where(and(eq(academicYear.institutionId, institutionId), eq(academicYear.label, "2026-2027")))
    )[0].id;

  it("a name changed at one institution, and its new address, leave the other's letter and a closed year's", async () => {
    const s = await pupil("Both");
    const closed = await letterFor(s.id, OLD_YEAR);
    const other = await letterFor(s.id, await year2026(RZG), RZG);
    const here = await letterFor(s.id, YEAR);
    const counts = async () => Promise.all([closed, other, here].map(async (id) => (await versionsOf(id)).length));
    expect(await counts()).toEqual([1, 1, 1]);

    const father = recordInputs.father.parse({
      version: s.version,
      familyId: s.familyId,
      familyVersion: await familyVersion(s.familyId),
      fatherName: "Fictional Father",
    });
    expect(await saveStudentSection(OFFICER, here, "father", father)).toEqual({ ok: true });
    expect(await counts()).toEqual([1, 1, 2]);

    const [rlc] = await db().select().from(institution).where(eq(institution.id, RLC));
    const save = (address: string | null) =>
      saveInstitution(ADMIN, {
        id: RLC,
        name: rlc.name,
        shortCode: rlc.shortCode,
        tradeLicenceNo: rlc.tradeLicenceNo,
        address,
        phone: rlc.phone?.replace("+971", ""),
        admissionNoFormat: rlc.admissionNoFormat,
        admissionNoStart: rlc.admissionNoStart,
      });
    try {
      expect(await save("A Third Example Street, Abu Dhabi")).toEqual({ ok: true });
      expect(await counts()).toEqual([1, 1, 3]);
    } finally {
      await save(rlc.address);
    }
  });

  it("a re-registration that changes printed details reaches the earlier letter of a year still open, not of one that is over", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T08:00:00Z") });
    try {
      const s = await pupil("Returning");
      const closed = await letterFor(s.id, OLD_YEAR);
      const open = await letterFor(s.id, await year2026(RLC));

      const id = await f.submit({
        admissionType: "re_registration",
        claimedAdmissionNo: s.admissionNo,
        studentName: s.fullName,
        dob: s.dob,
        mobile: "+971 50 222 3333",
      });
      await f.confirm(id, s.admissionNo);
      expect(code(await approveApplication(OFFICER, id))).toBe("ok");

      const [{ mobile }] = await db().select({ mobile: student.mobile }).from(student).where(eq(student.id, s.id));
      expect(mobile).not.toBe("+971501111111");
      expect((await versionsOf(closed)).map((d) => d.version)).toEqual([1]);
      const versions = await versionsOf(open);
      expect(versions.map((d) => [d.version, d.reason])).toEqual([
        [1, "approval"],
        [2, "change"],
      ]);
      expect(printed(snap(versions[1]), "Mobile number")?.value).toBe(mobile);
      expect(printed(snap(versions[0]), "Mobile number")?.value).toBe("+971501111111"); // v1 kept as it was
      expect((await letters(id)).map((d) => d.version)).toEqual([1]); // the new year's letter
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Codex round 2 on #10", () => {
  it("renaming a discount (same figures) is a new letter, and F2 keeps a note of each save", async () => {
    const id = await approved();
    expect(ok(await discountOf(id, { name: "Staff child", percent: 5, flat: 0 }))).toBe("ok");
    expect(ok(await discountOf(id, { name: "Special concession", percent: 5, flat: 0 }))).toBe("ok");
    expect((await letters(id)).map((d) => d.version)).toEqual([1, 2, 3]);
    // the old and new names are F2's Activity now (fee_change_note, M13 decision 7); screen 5's log has none after approval
    expect((await activityLog(id)).filter((e) => e.title === "Fees changed")).toEqual([]);
    const notes = await db()
      .select()
      .from(feeChangeNote)
      .where(eq(feeChangeNote.enrolmentId, (await enrolmentOf(id)).id));
    expect(notes.map((n) => n.summary).join("|")).toMatch(/Staff child.*Special concession/);
  });
});
