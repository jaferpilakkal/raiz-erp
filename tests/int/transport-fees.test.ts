import "./setup";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { latestDocument } from "@/lib/db/documents";
import { suggestAdmissionNo } from "@/lib/db/review";
import { division, enrolment, feeChangeNote, feePlan, student, transportRate } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { refreshDocuments } from "@/lib/documents/refresh";
import { approveApplication } from "@/lib/workflows/approve";
import { confirmApplication } from "@/lib/workflows/review";
import { placeStudent } from "@/lib/workflows/transport/places";
import { ADMIN, SUPER } from "./books";
import { code, fixtures, gradeId, row } from "./forms";
import { assertMoneyHeld } from "./money";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  busLinesOf,
  cleanSchools,
  clock,
  coordinator,
  notesOf,
  payOn,
  placeRows,
  rider,
  school,
  type School,
  untouched,
  withdrawn,
  addToTransport,
  changeArea,
  skipMonths,
  stopTransport,
  seenNow,
} from "./riders";

// Stage 3 tasks 4.2 and 4.3: a change of transport writes the fee lines through `setTransport`, its one writer, with one
// note and one version; documents and money follow as F2 has them. The workflows and the database are real. A school of
// its own, whose year bills April to June and September to March.
const APRIL = 0;
const MAY = 1;
const JUNE = 2;
const from = (bit: number) => ALL_MONTHS & ~((1 << bit) - 1);
const f = fixtures(`tfee-${Date.now()}`);
let a: School;
let baniyas: string;
let wathba: string;
let mussafah: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-05-10T08:00:00Z") });
  a = await school("TFE");
  [baniyas, wathba, mussafah] = [a.areas.Baniyas!, a.areas["Al Wathba"]!, a.areas.Mussafah!];
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  if (a) await cleanSchools([a.id]);
}, 60_000);

const move = (id: string, areaId: string, bit: number, shown: number, why = "Moved house", seen?: string) =>
  changeArea(coordinator(a.id), {
    enrolmentId: id,
    areaId,
    pickupPoint: "New gate",
    from: bit,
    routeId: null,
    reason: why || undefined,
    shown,
    seen,
  });
const stop = (id: string, last: number | null, shown: number) =>
  stopTransport(coordinator(a.id), { enrolmentId: id, last, reason: "Parents drive", shown });

const enrolmentOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const versionOf = async (id: string) =>
  (
    await db()
      .select({ v: feePlan.version })
      .from(feePlan)
      .where(eq(feePlan.id, (await enrolmentOf(id)).feePlanId))
  )[0]!.v;
const feeNotes = (id: string) =>
  db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id)).orderBy(asc(feeChangeNote.createdAt));
/** Everything a refused change must leave as it was. */
const everything = async (id: string) => ({
  ...(await untouched([id])),
  places: await placeRows(id),
  notes: await notesOf(id),
  feeNotes: await feeNotes(id),
});

/** A child who came through the form, with an admission letter and, in a class, the ID and OT cards. */
async function approved(inClass: boolean) {
  const sent = await f.submit({
    institutionId: a.id,
    year: "2027-2028",
    areaId: baniyas,
    transportOptIn: "yes",
    pickupPoint: "Old gate",
  });
  const form = await row(sent);
  const confirmed = {
    version: form.version,
    gradeId: form.gradeId,
    admissionType: form.admissionType,
    admissionNo: (await suggestAdmissionNo(a.year, a.id))!,
    admissionDate: "2027-04-01",
  };
  expect(code(await confirmApplication(SUPER, sent, confirmed, "confirm"))).toBe("ok");
  expect(code(await approveApplication(SUPER, sent))).toBe("ok");
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, sent));
  if (inClass) {
    const [d] = await db()
      .insert(division)
      .values({
        institutionId: a.id,
        academicYearId: a.year,
        programId: e!.programId,
        gradeId: await gradeId("GRADE-7", a.id),
        name: crypto.randomUUID().slice(0, 6),
        capacity: 25,
      })
      .returning({ id: division.id });
    await withActor(SUPER, "test", async (tx) => {
      await tx.update(enrolment).set({ divisionId: d!.id, status: "enrolled" }).where(eq(enrolment.id, e!.id));
      await refreshDocuments(tx, e!.id);
    });
  }
  return e!.id;
}
const paper = async (id: string, kind: "admission_letter" | "ot_card") => (await latestDocument(db(), id, kind))!;
const letter = async (id: string) => {
  const d = await paper(id, "admission_letter");
  const s = d.snapshot as LetterSnapshot;
  const conveyance = s.sections.find((x) => x.title === "Conveyance information")!;
  return {
    version: d.version,
    fees: s.fees,
    conveyance: Object.fromEntries(conveyance.rows.map((r) => [r.label, r.value])),
  };
};
const otArea = async (id: string) => {
  const d = await paper(id, "ot_card");
  const rows = (d.snapshot as { rows: { label: string; value: string }[] }).rows;
  return { version: d.version, area: rows.find((r) => r.label === "Area")!.value };
};

describe("documents after a change of area", () => {
  it("before the first payment: a new letter and a new OT card, one note and one version", async () => {
    clock("2027-04-05");
    const id = await approved(true);
    const before = { letter: await letter(id), card: await otArea(id), version: await versionOf(id) };
    expect(before.letter.conveyance).toMatchObject({ Area: "BANIYAS", "Transportation fee / month": "300" });
    // all ten months, 80 more each
    expect(code(await move(id, wathba, APRIL, 800))).toBe("ok");
    const after = await letter(id);
    expect(after.version).toBe(before.letter.version + 1);
    expect(after.conveyance).toMatchObject({ Area: "AL WATHBA", "Transportation fee / month": "380" });
    expect(after.fees).not.toEqual(before.letter.fees);
    expect(await otArea(id)).toEqual({ version: before.card.version + 1, area: "Al Wathba" });
    expect(await versionOf(id)).toBe(before.version + 1);
    expect(await feeNotes(id)).toMatchObject([{ note: "Moved house", feePlanVersion: before.version + 1 }]);
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: 0, amount: 300 },
      { areaId: wathba, monthMask: ALL_MONTHS, amount: 380 },
    ]);
  });

  it("after the first payment: the letter keeps its fees and Conveyance, the OT card is new", async () => {
    clock("2027-04-05");
    const id = await approved(true);
    await payOn(id, 500, "2027-04-05");
    const before = { letter: await letter(id), card: await otArea(id), version: await versionOf(id) };
    expect(code(await move(id, wathba, APRIL, 800))).toBe("ok");
    const after = await letter(id);
    expect(after.fees).toEqual(before.letter.fees);
    expect(after.conveyance).toEqual(before.letter.conveyance);
    expect(await otArea(id)).toEqual({ version: before.card.version + 1, area: "Al Wathba" });
    expect(await versionOf(id)).toBe(before.version + 1);
    expect(await feeNotes(id)).toHaveLength(1);
    // a later save by the office writes a new letter, and it still does not bring the area in (gap 5)
    await withActor(SUPER, "test", async (tx) => {
      const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, id));
      await tx.update(student).set({ fullName: "Renamed Fictional" }).where(eq(student.id, e!.studentId));
      await refreshDocuments(tx, id);
    });
    const later = await letter(id);
    expect(later.version).toBeGreaterThan(after.version);
    expect(later.fees).toEqual(before.letter.fees);
    expect(later.conveyance).toEqual(before.letter.conveyance);
    await assertMoneyHeld(id);
  });
});

describe("the figure the window showed (setTransport)", () => {
  it("refuses a difference that no longer holds, with nothing written at all", async () => {
    clock("2027-05-10");
    const id = await approved(true);
    const busId = await addBus([a.id]);
    const routeId = await addRoute(a.id, busId, [baniyas, wathba]);
    expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");
    const before = await everything(id);
    for (const shown of [0, 800, -720, 719]) expect(code(await move(id, wathba, MAY, shown))).toBe("fees_moved");
    expect(code(await stop(id, MAY, -1))).toBe("fees_moved");
    expect(await everything(id)).toEqual(before);
    expect(code(await move(id, wathba, MAY, 720))).toBe("ok"); // nine months, 80 more each
    expect(await versionOf(id)).toBe(before.plans[0]!.version + 1);
    expect(await feeNotes(id)).toHaveLength(1);
    expect(await notesOf(id)).toHaveLength(before.notes.length + 1);
  });

  it("asks for a reason when the fees move, and writes nothing without one", async () => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    const before = await everything(id);
    expect(code(await move(id, wathba, MAY, 720, ""))).toBe("reason_needed");
    expect(await everything(id)).toEqual(before);
  });
});

describe("an area that comes back", () => {
  it("is billed on its old line at its old price", async () => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    expect(code(await move(id, mussafah, JUNE, 8 * 200))).toBe("ok");
    const price = (monthlyFee: number) =>
      withActor(SUPER, "test", (tx) =>
        tx.update(transportRate).set({ monthlyFee }).where(eq(transportRate.areaId, baniyas)),
      );
    await price(999);
    try {
      expect(code(await move(id, baniyas, JUNE, -8 * 200))).toBe("ok");
    } finally {
      // both years' rows were raised
      await price(300);
      await withActor(SUPER, "test", (tx) =>
        tx.update(transportRate).set({ monthlyFee: 350 }).where(eq(transportRate.academicYearId, a.next)),
      );
    }
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: ALL_MONTHS, amount: 300 },
      { areaId: mussafah, monthMask: 0, amount: 500 },
    ]);
    expect((await enrolmentOf(id)).areaId).toBe(baniyas);
    expect(await feeNotes(id)).toHaveLength(2);
  });
});

describe("a paid year", () => {
  it("shows as overpaid on F2 after a stop", async () => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    await payOn(id, 9000 + 10 * 300, "2027-05-10");
    const state = async () =>
      (await studentFees(ADMIN, id, "2027-05-10"))!.terms.map((t) => [t.total, t.paid, t.state]);
    expect(await state()).toEqual([
      [3600, 3600, "Paid"],
      [4800, 4800, "Paid"],
      [3600, 3600, "Paid"],
    ]);
    expect(code(await stop(id, MAY, -8 * 300))).toBe("ok");
    expect(await state()).toEqual([
      [3300, 3600, "Overpaid"],
      [3600, 4800, "Overpaid"],
      [2700, 3600, "Overpaid"],
    ]);
    await assertMoneyHeld(id);
  });
});

describe("a child who is no longer at the school this year", () => {
  it.each([
    ["a completed year", { status: "completed", statusReason: "Year over", statusEffectiveDate: "2027-05-01" }],
    ["a withdrawn child", withdrawn],
  ] as const)("refuses every change for %s", async (_, gone) => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    await withActor(SUPER, "test", (tx) => tx.update(enrolment).set(gone).where(eq(enrolment.id, id)));
    const before = await everything(id);
    const who = coordinator(a.id);
    const of = { enrolmentId: id, reason: "Test" };
    expect(code(await move(id, wathba, MAY, 720))).toBe("not_riding");
    expect(code(await stop(id, MAY, -2400))).toBe("not_riding");
    expect(code(await skipMonths(who, { ...of, months: from(JUNE) & ~(1 << 5), shown: -300 }))).toBe("not_riding");
    const add = { ...of, areaId: wathba, pickupPoint: "Gate", months: from(MAY), routeId: null, shown: 720 };
    expect(code(await addToTransport(who, add))).toBe("not_here");
    expect(await everything(id)).toEqual(before);
  });
});

describe("two coordinators and a payment at the same moment on one child", () => {
  it("never deadlock and leave the figures consistent", async () => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    const busId = await addBus([a.id]);
    const routeId = await addRoute(a.id, busId, [baniyas, wathba]);
    expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");
    const PRICE: Record<string, number> = { [baniyas]: 300, [wathba]: 380 };
    const coming = from(JUNE);
    let saved = 0;
    for (let round = 0; round < 8; round++) {
      const now = await enrolmentOf(id);
      const lines = await busLinesOf(id);
      const ridden = lines.reduce((m, l) => m | l.monthMask, 0);
      const to = now.areaId === baniyas ? wathba : baniyas;
      // the figures each window shows before anybody saves: the area from June, and September off or back on
      const moved = lines.reduce((s, l) => s + bits(l.monthMask & coming) * (PRICE[to]! - l.amount), 0);
      const september = 1 << 5;
      const skipped = ridden & september ? -PRICE[now.areaId!]! : PRICE[now.areaId!]!;
      const version = await versionOf(id);
      const notes = (await feeNotes(id)).length;
      const seen = await seenNow(id); // both windows are open before either is saved
      const results = await Promise.all([
        move(id, to, JUNE, moved, undefined, seen),
        skipMonths(coordinator(a.id), {
          enrolmentId: id,
          months: (ridden ^ september) & coming,
          reason: "Away",
          shown: skipped,
          seen,
        }),
        payOn(id, 100, "2027-05-10"),
      ]);
      const codes = results.slice(0, 2).map((r) => code(r as Awaited<ReturnType<typeof move>>));
      // one of the two is through; the other was opened before it, so it is told to look again. Never a deadlock ("busy")
      expect([...codes].sort()).toEqual(["ok", "stale"]);
      const ok = codes.filter((c) => c === "ok").length;
      saved += ok;
      expect(await versionOf(id)).toBe(version + ok);
      expect(await feeNotes(id)).toHaveLength(notes + ok);
      const after = await busLinesOf(id);
      // no month is billed on two lines, and the year's facts agree with the lines
      expect(after.reduce((s, l) => s + bits(l.monthMask), 0)).toBe(bits(after.reduce((m, l) => m | l.monthMask, 0)));
      expect((await enrolmentOf(id)).areaId).toBe(codes[0] === "ok" ? to : now.areaId);
      expect(after.find((l) => l.monthMask & (1 << 11))!.areaId).toBe((await enrolmentOf(id)).areaId);
      await assertMoneyHeld(id);
    }
    expect(saved).toBe(8);
    expect((await placeRows(id)).filter((p) => !p.cancelledAt && !p.lastDay)).toHaveLength(1);
  }, 60_000);
});

function bits(mask: number) {
  return mask.toString(2).replaceAll("0", "").length;
}
