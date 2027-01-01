import "./setup";
import { rolesFor } from "./users";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { leftBalance } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { familyYears } from "@/lib/db/family/children";
import { askWindow } from "@/lib/db/family/transport";
import { feeYear } from "@/lib/db/fee-plan";
import {
  academicYear,
  circular,
  circularAudience,
  divisionTimetable,
  document,
  enrolment,
  family,
  familyBellRead,
  familyCircularRead,
  familyRequest,
  feePlan,
  feePlanLine,
  guardian,
  leaveRequest,
  onlinePayment,
  payment,
  reRegistration,
  refund,
  reportCard,
  student,
  studentRemark,
  termEntry,
  transportNote,
  transportRequest,
} from "@/lib/db/schema";
import { studentRecord } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { FAMILY_ELSEWHERE, HELD_ELSEWHERE } from "@/lib/validators/students";
import { approveApplication } from "@/lib/workflows/approve";
import { frozenPlan } from "@/tests/factories";
import { familyOf } from "./family";
import { portal } from "./family-portal";
import { areaId, BUDS, fixtures, gradeId, OFFICER, RLC, RZG, YEAR } from "./forms";
import { insertPayment, insertRefund } from "./money";

// DR-42, A14, Q18: which office may change a child's details and the family's, through the real actions. And task 8.4:
// every parent page, action and route, asked by whoever it is not for.
const session = vi.hoisted(() => ({ user: null as unknown, signedIn: null as string | null }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { storage } = vi.hoisted(() => ({ storage: new Map<string, Buffer>() }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: session.signedIn ? { id: session.signedIn } : null } }) },
  }),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://files.test/${path}` }, error: null }),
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
    expect((await studentRecord(old.id, session.user as AuthUser))!.holds).toEqual({ child: true, family: true });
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
    expect((await studentRecord(old.id, session.user as AuthUser))!.holds).toEqual({ child: false, family: false });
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
    expect((await studentRecord(now.id, session.user as AuthUser))!.holds).toEqual({ child: true, family: true });
    expect(await unlockAction("enrolment", "father", now.id)).toEqual({ ok: true });
    expect(await actions.saveRecordAction(now.id, "father", await father(child, "+971 50 111 0004"))).toEqual({
      ok: true,
    });
    expect(await actions.savePhotoAction(now.id, await photo())).toEqual({ ok: true });
  });

  it("with a younger sibling at Raiz Global the parents may be changed from the old page, the child's own not", async () => {
    await approved({ email, institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" });
    officer(RZG);
    expect((await studentRecord(old.id, session.user as AuthUser))!.holds).toEqual({ child: false, family: true });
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
        .set({ status: "completed", statusEffectiveDate: "2028-03-31" })
        .where(eq(enrolment.id, now.id)),
    );
    made.push(now.id); // its payment goes with the triggers off too
    await insertPayment({ ...money(now, await leftBalance(now.id)), receivedOn: "2026-12-01", receiptNo: `${TAG}-R2` });
    officer(RZG); // the first of the two offices, where nothing is owed
    expect((await studentRecord(old.id, session.user as AuthUser))!.holds).toEqual({ child: false, family: true });
    expect(await actions.saveRecordAction(old.id, "health", await health(child))).toEqual(elsewhere);

    officer(RLC); // the last one; the younger sibling is at Raiz Global
    expect((await studentRecord(now.id, session.user as AuthUser))!.holds).toEqual({ child: true, family: false });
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

// ---- task 8.4 ----

/** Every page and route under a folder, by its address: a route group is no part of it. */
const found = (root: string, file: string) =>
  (readdirSync(root, { recursive: true }) as string[])
    .filter((path) => path === file || path.endsWith(`/${file}`))
    .map((path) => join(path, "..").replace(/\(\w+\)\/?/g, "").replace(/^\.$|\/$/g, "")); // prettier-ignore
const actionsOf = () =>
  readdirSync("lib/actions")
    .filter((name) => /^family(-[\w-]+)?\.ts$/.test(name))
    .flatMap((name) =>
      [...readFileSync(`lib/actions/${name}`, "utf8").matchAll(/export async function (\w+)/g)].map((m) => m[1]!),
    );

/** Pages and actions anybody may ask, each with why. */
const PUBLIC: Record<string, string> = {
  "page sign-in": "the door itself",
  "page forgot-password": "asks for an email and answers the same for every one",
  "page choose-password": "opens nothing without a mailed link's token",
  familySignInAction: "email and password",
  familySignOutAction: "ends this browser's session",
  choosePasswordAction: "a mailed link's token is all it takes (family-login)",
  familyForgotPasswordAction: "answers the same for every email (family-login)",
  payByLinkAction: "a payment link's token is all it takes (online-pay)",
};

/** What a family has: one of everything a parent can name by its id. */
async function things(label: string) {
  const email = `${label}.${TAG}@example.com`.toLowerCase();
  const child = await p.admit(email, { studentName: `${label} ${TAG}` });
  const { divisionId } = await p.allocate(child, `Teacher ${label}`);
  const own = { enrolmentId: child.enrolmentId, institutionId: RLC, academicYearId: YEAR };
  const path = () => `${RLC}/${crypto.randomUUID()}.pdf`;
  const ids = await withActor(OFFICER, "test", async (tx) => {
    await tx
      .update(student)
      .set({ photoPath: `${RLC}/photo.jpg` })
      .where(eq(student.id, child.studentId));
    const [remark] = await tx.insert(studentRemark).values({ ...own, kind: "remark", text: "Fictional", path: path(), fileName: "r.pdf", addedBy: OFFICER }).returning(); // prettier-ignore
    const [card] = await tx.insert(reportCard).values({ ...own, term: 1, path: path(), fileName: "c.pdf", uploadedBy: OFFICER }).returning(); // prettier-ignore
    const [table] = await tx.insert(divisionTimetable).values({ institutionId: RLC, divisionId, path: path(), fileName: "t.pdf", uploadedBy: OFFICER }).returning(); // prettier-ignore
    const [news] = await tx.insert(circular).values({ institutionId: RLC, academicYearId: YEAR, readers: "parents", sender: "academic", title: `${TAG} ${label}`, text: "Fictional", postedBy: OFFICER, path: path(), fileName: "n.pdf" }).returning(); // prettier-ignore
    await tx.insert(circularAudience).values({ circularId: news!.id, institutionId: RLC, academicYearId: YEAR, gradeId: await gradeId("GRADE-7"), divisionId }); // prettier-ignore
    const [leave] = await tx.insert(leaveRequest).values({ ...own, fromDate: "2027-10-28", toDate: "2027-10-28", reason: "Fictional", askedBy: OFFICER }).returning(); // prettier-ignore
    const [ride] = await tx.insert(transportRequest).values({ ...own, kind: "stop", months: 1 << 8, askedBy: OFFICER }).returning(); // prettier-ignore
    const [change] = await tx.insert(familyRequest).values({ familyId: child.familyId, about: "contacts", ask: "Fictional", askedBy: OFFICER }).returning(); // prettier-ignore
    const [paid] = await tx.insert(onlinePayment).values({ institutionId: RLC, familyId: child.familyId, what: "month", amountFils: 1000, source: "login" }).returning(); // prettier-ignore
    const [letter] = await tx.select().from(document).where(eq(document.enrolmentId, child.enrolmentId));
    return { remark: remark!.id, card: card!.id, table: table!.id, news: news!.id, leave: leave!.id, ride: ride!.id, change: change!.id, paid: paid!.id, letter: letter!.id }; // prettier-ignore
  });
  return { ...child, ...ids, name: `${label} ${TAG}`, login: await p.signIn(child.familyId) };
}
type Things = Awaited<ReturnType<typeof things>>;

const p = portal(`s4doors-${Date.now()}`);
let mine: Things;
let theirs: Things; // another family's login
let shut: Things; // its only child has left and owes nothing: the login is closed
let own: Things; // what its own actions are tried on, since they write
/** A start of transport the workflow takes: the months and area the parent's window offers. */
let start: Record<string, string>;

beforeAll(async () => {
  mine = await things("Mine");
  theirs = await things("Theirs");
  shut = await things("Shut");
  own = await things("Own");
  await p.withdraw(shut, "2026-12-01");
  const owes = await leftBalance(shut.enrolmentId);
  if (owes > 0) await p.pay(shut, owes);
  expect(await familyYears(shut.familyId)).toEqual([]);
  const year = (await familyYears(own.familyId)).find((y) => y.enrolmentId === own.enrolmentId)!;
  const asked = (await askWindow(year, { kind: "start" }))!;
  if (asked.kind !== "start") throw new Error(asked.kind);
  const areaId = asked.areas[0]!.id;
  start = { kind: "start", months: String(asked.months), areaId, pickupPoint: "Gate 1" };
}, 60_000);
afterAll(async () => {
  const all = [mine, theirs, shut, own].filter(Boolean);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
    await tx.delete(onlinePayment).where(inArray(onlinePayment.id, all.map((t) => t.paid))); // prettier-ignore
    await tx.delete(transportRequest).where(inArray(transportRequest.enrolmentId, all.map((t) => t.enrolmentId))); // prettier-ignore
    await tx.delete(transportNote).where(inArray(transportNote.enrolmentId, all.map((t) => t.enrolmentId))); // prettier-ignore
  });
  await p.cleanup();
});

type Page = (props: { params: Promise<object>; searchParams: Promise<object> }) => Promise<unknown>;
const open = async (file: () => Promise<{ default: unknown }>, params: object = {}, searchParams: object = {}) => {
  const page = (await file()).default as Page;
  const tree = await page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) });
  // the tree as the page returned it: every value it would hand to what it draws
  return inspect(tree, { depth: 20, maxArrayLength: null, maxStringLength: null });
};
const get = async (file: Promise<{ GET: unknown }>, params: object) => {
  const GET = (await file).GET as (r: NextRequest, c: { params: Promise<object> }) => Promise<Response>;
  return (await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve(params) })).status;
};
const form = (o: Record<string, string>) => fd(o);

/**
 * Every door, asked for `t`'s things. `not`: what another family's login gets (a page without an id shows its own, and
 * none of `t`'s). `route`: answers a status; the others send whoever is no family to the sign-in.
 */
type Door = { ask: (t: Things) => Promise<unknown>; not?: "not found" | "refused" | "own only"; route?: true };
const parent = () => import("@/lib/actions/family");
const file = (kind: string, id: (t: Things) => string): Door => ({
  route: true,
  ask: (t) => get(import("@/app/api/family/files/[kind]/[id]/route"), { kind, id: id(t) }),
});
const DOORS: Record<string, Door> = {
  "page ": { not: "own only", ask: () => open(() => import("@/app/(family)/family/(home)/page")) },
  "page children/[enrolmentId]": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/(home)/children/[enrolmentId]/page"), { enrolmentId: t.enrolmentId }), // prettier-ignore
  },
  "page fees": { not: "own only", ask: () => open(() => import("@/app/(family)/family/(home)/fees/page")) },
  "page circulars": { not: "own only", ask: () => open(() => import("@/app/(family)/family/(home)/circulars/page")) },
  "page circulars/[id]": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/(home)/circulars/[id]/page"), { id: t.news }),
  },
  "page leave": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/(home)/leave/page"), {}, { child: t.enrolmentId }),
  },
  "page re-register/[enrolmentId]": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/(home)/re-register/[enrolmentId]/page"), { enrolmentId: t.enrolmentId }), // prettier-ignore
  },
  "page transport": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/(home)/transport/page"), {}, { child: t.enrolmentId }),
  },
  // with no Nomod key in the tests it sends the family back to Fees, which is no refusal of theirs
  "page pay": {
    not: "own only",
    ask: () =>
      open(() => import("@/app/(family)/family/(home)/pay/page"), {}, { institution: RLC }).catch((e: Error) => {
        if (e.message !== "redirect:/family/fees") throw e;
        return e.message;
      }),
  },
  "page pay/[id]": {
    not: "not found",
    ask: (t) => open(() => import("@/app/(family)/family/pay/[id]/page"), { id: t.paid }),
  },
  "api documents/[id]": {
    route: true,
    ask: (t) => get(import("@/app/api/family/documents/[id]/route"), { id: t.letter }),
  },
  "file photo": file("photo", (t) => t.enrolmentId),
  "file report-card": file("report-card", (t) => t.card),
  "file timetable": file("timetable", (t) => t.table),
  "file remark": file("remark", (t) => t.remark),
  "file circular": file("circular", (t) => t.news),
  askChangeAction: {
    not: "refused",
    ask: async (t) => (await parent()).askChangeAction(t.enrolmentId, undefined, form({ about: "health", ask: "No" })),
  },
  takeBackChangeAction: { not: "refused", ask: async (t) => (await parent()).takeBackChangeAction(t.change) },
  askLeaveAction: {
    not: "refused",
    ask: async (t) =>
      (await parent()).askLeaveAction(undefined, form({ enrolmentId: t.enrolmentId, length: "days", from: "2027-11-08", to: "2027-11-08", reason: "No" })), // prettier-ignore
  },
  takeBackLeaveAction: {
    not: "refused",
    ask: async (t) => (await parent()).takeBackLeaveAction(t.enrolmentId, t.leave),
  },
  askTransportAction: {
    not: "refused",
    ask: async (t) => (await parent()).askTransportAction(t.enrolmentId, undefined, form(start)),
  },
  takeBackTransportAction: {
    not: "refused",
    ask: async (t) => (await parent()).takeBackTransportAction(t.enrolmentId, t.ride),
  },
  placePinAction: {
    not: "refused",
    ask: async (t) => (await parent()).placePinAction(t.enrolmentId, undefined, form({ lat: "24.4", lng: "54.4" })),
  },
  reRegisterAction: {
    not: "refused",
    ask: async (t) =>
      (await parent()).reRegisterAction(t.enrolmentId, undefined, form({ version: "0", email: "own@example.com", areaId: start.areaId!, villaDetails: "Villa 1" })), // prettier-ignore
  },
  notComingAction: {
    not: "refused",
    ask: async (t) => (await parent()).notComingAction(t.enrolmentId, undefined, form({ reason: "Moving" })),
  },
  readFamilyCircularAction: { not: "refused", ask: async (t) => (await parent()).readFamilyCircularAction(t.news) },
  // it names no child: another family pays its own, and nothing is made for this one
  payAction: {
    not: "own only",
    ask: async () =>
      (await import("@/lib/actions/family-pay")).payAction(undefined, form({ institutionId: RLC, what: "month", amount: "1" })), // prettier-ignore
  },
  openFamilyBellItemAction: {
    not: "own only",
    ask: async (t) => (await import("@/lib/actions/family-bell")).openFamilyBellItemAction(`remark:${t.remark}`),
  },
};

/** What could be written about a family by any of the doors. */
const trace = async (t: Things) => ({
  asked: await db().select().from(familyRequest).where(eq(familyRequest.familyId, t.familyId)),
  leave: await db().select().from(leaveRequest).where(eq(leaveRequest.enrolmentId, t.enrolmentId)),
  ride: await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, t.enrolmentId)),
  circulars: await db().select().from(familyCircularRead).where(eq(familyCircularRead.familyId, t.familyId)),
  bell: await db().select().from(familyBellRead).where(eq(familyBellRead.familyId, t.familyId)),
  paid: await db().select().from(onlinePayment).where(eq(onlinePayment.familyId, t.familyId)),
  next: await db().select().from(reRegistration).where(eq(reRegistration.studentId, t.studentId)),
});

describe("the parent's doors (8.4)", () => {
  it("are all in the table: a new page, route, file kind or action needs a row", () => {
    const kinds = [
      ...readFileSync("app/api/family/files/[kind]/[id]/route.ts", "utf8").matchAll(/\["([\w-]+)", \w+\]/g),
    ];
    const doors = [
      ...found("app/(family)/family", "page.tsx").map((path) => `page ${path}`),
      ...found("app/api/family", "route.ts")
        .filter((path) => path !== "files/[kind]/[id]")
        .map((path) => `api ${path}`),
      ...kinds.map((m) => `file ${m[1]}`),
      ...actionsOf(),
    ];
    expect(kinds).not.toHaveLength(0);
    expect([...Object.keys(DOORS), ...Object.keys(PUBLIC)].sort()).toEqual(doors.sort());
  });

  it("open to the family itself, so a refusal below is one", async () => {
    session.signedIn = mine.login;
    for (const [name, door] of Object.entries(DOORS)) {
      if (door.route)
        expect([name, await door.ask(mine)], name).toEqual([name, name.startsWith("api") ? expect.any(Number) : 307]); // prettier-ignore
      else if (name.startsWith("page ")) await expect(door.ask(mine), name).resolves.toEqual(expect.any(String));
    }
    expect(await DOORS["page "]!.ask(mine)).toContain(mine.name);
  });

  it("take the family's own actions, so the refusal of a stranger is one", async () => {
    session.signedIn = own.login;
    // in this order: one transport request waits at a time, and the pin is for a child who rides or has asked to
    const writes = ["askChangeAction", "takeBackChangeAction", "askLeaveAction", "takeBackLeaveAction", "takeBackTransportAction", "askTransportAction", "takeBackTransportAction", "placePinAction", "readFamilyCircularAction"]; // prettier-ignore
    for (const [i, name] of writes.entries()) {
      // the second take back is of the request just made
      const made = (await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, own.enrolmentId))).find((r) => !r.outcome); // prettier-ignore
      const t = { ...own, ride: made?.id ?? own.ride };
      if (i === 7) expect(await DOORS.askTransportAction!.ask(own), name).toMatchObject({ ok: true });
      const got = await DOORS[name]!.ask(t);
      expect(got, `${name} ${JSON.stringify(got)}`).toMatchObject({ ok: true });
    }
    // it names no child, and with no Nomod key nothing is made: the answer is the workflow's, not the sign-in's
    expect(await DOORS.payAction!.ask(own)).toMatchObject({ ok: false, error: { code: expect.any(String) } });
    // no window is open here (an answer that is taken: rereg-answer), so again the workflow's own words
    for (const name of ["reRegisterAction", "notComingAction"])
      expect(await DOORS[name]!.ask(own), name).toMatchObject({ ok: false, error: { code: "not_asked" } });
    await expect(DOORS.openFamilyBellItemAction!.ask(own)).rejects.toThrow(`redirect:/family/children/${own.enrolmentId}`); // prettier-ignore
    const covered = [...writes, "payAction", "reRegisterAction", "notComingAction", "openFamilyBellItemAction"];
    expect(Object.keys(DOORS).filter((name) => name.endsWith("Action") && !covered.includes(name))).toEqual([]);
  });

  it("refuse another family", async () => {
    session.signedIn = theirs.login;
    const before = await trace(mine);
    for (const [name, door] of Object.entries(DOORS)) {
      if (door.route) expect(await door.ask(mine), name).toBe(404);
      else if (door.not === "not found") await expect(door.ask(mine), name).rejects.toThrow("not found");
      else if (door.not === "refused")
        expect(await door.ask(mine), name).toMatchObject({ ok: false, error: { code: "not_found" } });
      else {
        const got = await door.ask(mine);
        for (const word of [mine.name, mine.enrolmentId, mine.news])
          expect(JSON.stringify(got ?? null), name).not.toContain(word);
      }
    }
    expect(await trace(mine)).toEqual(before);
  });

  it.each([
    ["a member of staff", () => OFFICER, () => mine],
    ["a closed login, for what was its own", () => shut.login, () => shut],
    ["nobody signed in", () => null, () => mine],
  ])("refuse %s", async (_who, as, whose) => {
    session.signedIn = as();
    const before = await trace(whose());
    for (const [name, door] of Object.entries(DOORS))
      if (door.route) expect(await door.ask(whose()), name).toBe(401);
      // Nomod sends a payer back to the payment's page, which may answer "not found" instead of asking to sign in
      else if (name === "page pay/[id]") await expect(door.ask(whose()), name).rejects.toThrow(/sign-in|not found/);
      else await expect(door.ask(whose()), name).rejects.toThrow("redirect:/family/sign-in");
    expect(await trace(whose())).toEqual(before);
  });
});
