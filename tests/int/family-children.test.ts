import "./setup";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { getFamily, requireFamily } from "@/lib/auth/family";
import { db } from "@/lib/db/client";
import { leftBalance } from "@/lib/db/collection";
import { familiesOf } from "@/lib/db/families";
import { cardsOf, familyScope, familyYear, familyYears } from "@/lib/db/family/children";
import { familyHome } from "@/lib/db/family/home";
import { childPage } from "@/lib/db/family/child";
import {
  circular,
  document,
  divisionTimetable,
  enrolment,
  familyRequest,
  payment,
  reportCard,
  student,
  studentRemark,
} from "@/lib/db/schema";
import { circularsOfEnrolment } from "@/lib/db/teachers/circulars";
import { withActor } from "@/lib/db/with-actor";
import { askLeave } from "@/lib/workflows/teachers/requests";
import { askNewPassword, makeLink } from "@/lib/workflows/family/login";
import { addChild } from "@/lib/workflows/family/office";
import { askChange } from "@/lib/workflows/family/requests";
import { askTransport } from "@/lib/workflows/transport/requests";
import { SUPER } from "./books";
import { code, OFFICER, RLC, YEAR } from "./forms";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 tasks 4.1 and 4.4: whose years a family sees, what every page, document and file refuses, and the login of a
// family whose last child has gone. The pages' reads, the routes and the actions are real; who is signed in is a
// stand-in, and storage a signed address.
const auth = vi.hoisted(() => ({ userId: null as string | null, staff: null as unknown, signedOut: 0 }));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({
    auth: {
      getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }),
      signInWithPassword: async () => ({ data: { user: { id: auth.userId } }, error: null }),
      signOut: async () => void auth.signedOut++,
    },
  }),
  supabaseAdmin: () => ({
    auth: { admin: { createUser: async () => ({ data: { user: { id: auth.userId } }, error: null }) } },
    storage: { from: () => ({ download: async () => ({ data: null, error: new Error("none") }) }) },
  }),
}));
vi.mock("@/lib/auth", () => ({ getUser: async () => auth.staff, requireUser: async () => auth.staff }));
vi.mock("@/lib/auth/client-ip", () => ({ clientIp: async () => `test-${Date.now()}-${Math.random()}` }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/documents/read", async (real) => ({
  ...(await real<typeof import("@/lib/documents/read")>()),
  signedUrl: async (bucket: string, path: string | null) => path && `https://files.test/${bucket}/${path}`,
}));
const documents = await import("@/app/api/family/documents/[id]/route");
const files = await import("@/app/api/family/files/[kind]/[id]/route");
const staffDocuments = await import("@/app/api/documents/[id]/route");
const staffFiles = await import("@/app/api/teacher-files/[kind]/[id]/route");
const { askChangeAction, takeBackChangeAction } = await import("@/lib/actions/family");
const { choosePasswordAction, familySignInAction } = await import("@/lib/actions/family-auth");

const TAG = `s4home-${Date.now()}`;
const p = portal(TAG);
const email = (n: string) => `${n}.${TAG}@example.com`.toLowerCase();

type Rows = { remark: string; report: string; timetable: string; circular: string; letter: string; card: string };
let ours: Child;
let theirs: Child;
let oursRows: Rows;
let theirsRows: Rows;
let oursLogin: string;
let theirsLogin: string;

const path = (at: string, ext = "pdf") => `${at}/${crypto.randomUUID()}.${ext}`;

/** A child's remark, report card, timetable and circular, and the letter and ID card their steps made. */
async function rows(child: Child, divisionId: string, grade: string): Promise<Rows> {
  const own = { institutionId: child.at, academicYearId: YEAR };
  return withActor(SUPER, "test", async (tx) => {
    await tx
      .update(student)
      .set({ photoPath: `${child.at}/photo.jpg` })
      .where(eq(student.id, child.studentId));
    const [remark] = await tx
      .insert(studentRemark)
      .values({
        ...own,
        enrolmentId: child.enrolmentId,
        kind: "remark",
        text: "Fictional",
        path: path(child.at),
        fileName: "note.pdf",
        addedBy: OFFICER,
      }) // prettier-ignore
      .returning();
    const [report] = await tx
      .insert(reportCard)
      .values({
        ...own,
        enrolmentId: child.enrolmentId,
        term: 1,
        path: path(child.at),
        fileName: "t1.pdf",
        uploadedBy: OFFICER,
      }) // prettier-ignore
      .returning();
    const [timetable] = await tx
      .insert(divisionTimetable)
      .values({ institutionId: child.at, divisionId, path: path(child.at), fileName: "tt.pdf", uploadedBy: OFFICER })
      .returning();
    const [posted] = await tx
      .insert(circular)
      .values({
        ...own,
        readers: "parents",
        sender: "academic",
        title: `${TAG} ${grade}`,
        text: "Fictional",
        path: path(child.at),
        fileName: "c.pdf",
        postedBy: OFFICER,
      }) // prettier-ignore
      .returning();
    // for this division alone
    await tx.execute(sql`insert into circular_audience (circular_id, institution_id, academic_year_id, readers, grade_id, division_id)
      select ${posted!.id}, institution_id, academic_year_id, 'parents', grade_id, division_id from enrolment where id = ${child.enrolmentId}`);
    const made = await tx.select().from(document).where(eq(document.enrolmentId, child.enrolmentId));
    return {
      remark: remark!.id,
      report: report!.id,
      timetable: timetable!.id,
      circular: posted!.id,
      letter: made.find((d) => d.kind === "admission_letter")!.id,
      card: made.find((d) => d.kind === "id_card")!.id,
    };
  });
}

beforeAll(async () => {
  ours = await p.admit(email("ours"));
  theirs = await p.admit(email("theirs"));
  const [a, b] = [await p.allocate(ours, "Noor Example"), await p.allocate(theirs)];
  oursRows = await rows(ours, a.divisionId, "ours");
  theirsRows = await rows(theirs, b.divisionId, "theirs");
  [oursLogin, theirsLogin] = [await p.signIn(ours.familyId), await p.signIn(theirs.familyId)];
}, 60_000);
afterAll(async () => await p.cleanup());
beforeEach(() => {
  auth.userId = oursLogin;
  auth.staff = null;
});

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const documentStatus = async (id: string) =>
  (await documents.GET(new NextRequest(`http://localhost/api/family/documents/${id}`), at(id))).status;
const fileStatus = async (kind: string, id: string) =>
  (await files.GET(new Request("http://localhost"), { params: Promise.resolve({ kind, id }) })).status;
const me = async () => (await getFamily())!;

describe("the family's scope", () => {
  it("shows its own years and no other's, and a bad id like an unknown one", async () => {
    const family = await me();
    expect((await familyScope(family)).map((y) => y.enrolmentId)).toEqual([ours.enrolmentId]);
    expect(await familyYear(family, ours.enrolmentId)).toMatchObject({ studentId: ours.studentId, live: true });
    for (const id of [theirs.enrolmentId, crypto.randomUUID(), "nonsense"]) {
      expect(await familyYear(family, id)).toBeNull();
      expect(await childPage(family, id)).toBeNull();
    }
    const home = await familyHome(family);
    expect(home.cards.map((c) => c.year.enrolmentId)).toEqual([ours.enrolmentId]);
    expect(home.circulars.map((c) => c.id)).toEqual([oursRows.circular]);
  });

  it("serves its own documents and files", async () => {
    expect(await documentStatus(oursRows.letter)).toBe(200);
    expect(await documentStatus(oursRows.card)).toBe(200);
    expect(await fileStatus("photo", ours.enrolmentId)).toBe(307);
    expect(await fileStatus("report-card", oursRows.report)).toBe(307);
    expect(await fileStatus("timetable", oursRows.timetable)).toBe(307);
    expect(await fileStatus("remark", oursRows.remark)).toBe(307);
    expect(await fileStatus("circular", oursRows.circular)).toBe(307);
  }, 30_000);

  it("refuses another family's child, document, photo, report card, remark, circular and timetable", async () => {
    expect(await documentStatus(theirsRows.letter)).toBe(404);
    expect(await documentStatus(theirsRows.card)).toBe(404);
    expect(await fileStatus("photo", theirs.enrolmentId)).toBe(404);
    expect(await fileStatus("report-card", theirsRows.report)).toBe(404);
    expect(await fileStatus("timetable", theirsRows.timetable)).toBe(404);
    expect(await fileStatus("remark", theirsRows.remark)).toBe(404);
    expect(await fileStatus("circular", theirsRows.circular)).toBe(404);
    for (const kind of ["photo", "report-card", "nonsense"]) expect(await fileStatus(kind, "nonsense")).toBe(404);
    expect(await documentStatus("nonsense")).toBe(404);
    // and they are theirs: the same ids open for them
    auth.userId = theirsLogin;
    expect(await fileStatus("report-card", theirsRows.report)).toBe(307);
    expect(await documentStatus(theirsRows.letter)).toBe(200);
  }, 30_000);

  it("refuses an older version of a card and a document that is not a letter or card", async () => {
    const [old] = await db().select().from(document).where(eq(document.id, oursRows.card));
    const insert = (over: Partial<typeof document.$inferInsert>) =>
      withActor(SUPER, "test", async (tx) => {
        const [d] = await tx
          .insert(document)
          .values({ ...old!, id: undefined, contentHash: `${TAG}-${over.kind ?? "newer"}`, ...over })
          .returning({ id: document.id });
        return d!.id;
      });
    await p.pay(ours, 100);
    const [paid] = await db().select().from(payment).where(eq(payment.enrolmentId, ours.enrolmentId));
    const newer = await insert({ version: old!.version + 1 });
    const money = await insert({ kind: "receipt", version: 1, paymentId: paid!.id });
    expect(await documentStatus(oursRows.card)).toBe(404);
    expect(await documentStatus(newer)).toBe(200);
    expect(await documentStatus(money)).toBe(404);
  }, 30_000);

  it("keeps a family and a staff session apart", async () => {
    // a staff session is nobody to the family's pages and routes
    auth.userId = SUPER;
    auth.staff = {
      ...authUserFor(SUPER, "super_admin"),
      fullName: "Test",
      email: null,
      employmentId: null,
    } satisfies SessionUser;
    expect(await getFamily()).toBeNull();
    await expect(requireFamily()).rejects.toThrow("redirect:/family/sign-in");
    expect(await documentStatus(oursRows.letter)).toBe(401);
    expect(await fileStatus("report-card", oursRows.report)).toBe(401);
    await expect(askChangeAction(ours.enrolmentId, undefined, new FormData())).rejects.toThrow("redirect:");
    // a family's session is nobody to the staff's
    auth.userId = oursLogin;
    auth.staff = null;
    const staff = await staffDocuments.GET(new NextRequest("http://localhost/x"), at(oursRows.letter));
    expect(staff.status).toBe(401);
    const file = await staffFiles.GET(new Request("http://localhost"), {
      params: Promise.resolve({ kind: "report-card", id: oursRows.report }),
    });
    expect(file.status).toBe(401);
  });

  it("refuses what has been removed, replaced, withdrawn or left behind", async () => {
    const gone = { replacedAt: new Date(), replacedBy: OFFICER };
    await withActor(SUPER, "test", async (tx) => {
      await tx.update(studentRemark).set({ removedAt: new Date(), removedBy: OFFICER }).where(eq(studentRemark.id, oursRows.remark)); // prettier-ignore
      await tx.update(reportCard).set(gone).where(eq(reportCard.id, oursRows.report));
      await tx.update(circular).set({ withdrawnAt: new Date(), withdrawnBy: OFFICER }).where(eq(circular.id, oursRows.circular)); // prettier-ignore
    });
    expect(await fileStatus("remark", oursRows.remark)).toBe(404);
    expect(await fileStatus("report-card", oursRows.report)).toBe(404);
    expect(await fileStatus("circular", oursRows.circular)).toBe(404);

    const [old] = await db().select().from(divisionTimetable).where(eq(divisionTimetable.id, oursRows.timetable));
    const newer = await withActor(SUPER, "test", async (tx) => {
      await tx.update(divisionTimetable).set(gone).where(eq(divisionTimetable.id, old!.id));
      const [made] = await tx
        .insert(divisionTimetable)
        .values({ ...old!, id: undefined, path: path(ours.at) })
        .returning({ id: divisionTimetable.id });
      return made!.id;
    });
    expect(await fileStatus("timetable", oursRows.timetable)).toBe(404);
    expect(await fileStatus("timetable", newer)).toBe(307);

    // moved to the other family's class: the class left behind is closed to them
    const [their] = await db().select().from(enrolment).where(eq(enrolment.id, theirs.enrolmentId));
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ divisionId: their!.divisionId }).where(eq(enrolment.id, ours.enrolmentId)),
    );
    expect(await fileStatus("timetable", newer)).toBe(404);
    expect(await fileStatus("timetable", theirsRows.timetable)).toBe(307);
  }, 30_000);

  it("follows a child moved to another family: the old login no longer sees them, the new one does", async () => {
    const moved = await p.admit(email("from"));
    const stays = await p.admit(email("from"), { dob: "2016-06-06" });
    const taker = await p.admit(email("to"));
    const [from, to] = [await p.signIn(moved.familyId), await p.signIn(taker.familyId)];
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(student)
        .set({ photoPath: `${moved.at}/moved.jpg` })
        .where(eq(student.id, moved.studentId)),
    );
    auth.userId = from;
    expect(await fileStatus("photo", moved.enrolmentId)).toBe(307);
    const [{ admissionNo }] = await db().select().from(student).where(eq(student.id, moved.studentId));
    const office = authUserFor(SUPER, "super_admin");
    expect(await addChild(office, { familyId: taker.familyId, admissionNo })).toMatchObject({ ok: true });

    const ids = async () => (await familyScope((await me())!)).map((y) => y.enrolmentId).sort();
    expect(await ids()).toEqual([stays.enrolmentId]);
    expect(await childPage((await me())!, moved.enrolmentId)).toBeNull();
    expect(await fileStatus("photo", moved.enrolmentId)).toBe(404);
    auth.userId = to;
    expect(await ids()).toEqual([moved.enrolmentId, taker.enrolmentId].sort());
    expect(await fileStatus("photo", moved.enrolmentId)).toBe(307);
  }, 60_000);

  it("asks for a change of its own child only, and takes back only its own request", async () => {
    const form = (ask: string, about = "health") => {
      const f = new FormData();
      f.set("about", about);
      f.set("ask", ask);
      return f;
    };
    const ask = async (enrolmentId: string, f: FormData) => code(await askChangeAction(enrolmentId, undefined, f));
    expect(await ask(theirs.enrolmentId, form("Peanuts"))).toBe("not_found");
    expect(await ask(ours.enrolmentId, form("  "))).toBe("invalid");
    expect(await ask(ours.enrolmentId, form("Peanuts"))).toBe("ok");
    const [mine] = await db().select().from(familyRequest).where(eq(familyRequest.familyId, ours.familyId));
    expect(mine).toMatchObject({ studentId: ours.studentId, about: "health", askedBy: oursLogin });
    auth.userId = theirsLogin;
    expect(code(await takeBackChangeAction(mine!.id))).toBe("not_found");
    expect(code(await takeBackChangeAction("nonsense"))).toBe("not_found");
    expect((await childPage((await me())!, theirs.enrolmentId))!.requests).toEqual([]);
    auth.userId = oursLogin;
    expect((await childPage(await me(), ours.enrolmentId))!.requests).toMatchObject([{ id: mine!.id, outcome: null }]);
    expect(code(await takeBackChangeAction(mine!.id))).toBe("ok");
    expect((await childPage(await me(), ours.enrolmentId))!.requests[0]!.outcome).toBe("taken_back");
  });
});

describe("a child who has left (4.4)", () => {
  const LEFT = "2027-11-30";
  const AFTER = "2027-12-05";
  let child: Child;
  let login: string;
  let yearTotal: number;

  beforeAll(async () => {
    child = await p.admit(email("leaver"));
    await p.allocate(child);
    login = await p.signIn(child.familyId);
    await p.withdraw(child, LEFT);
    yearTotal = await leftBalance(child.enrolmentId); // Fee accounts' own
  }, 60_000);

  it("is at school until the leaving day, and then only owes", async () => {
    const family = { familyId: child.familyId, name: "Fictional Father" };
    expect((await familyYears(child.familyId, LEFT))[0]).toMatchObject({ live: true });
    const [y] = await familyYears(child.familyId, AFTER);
    expect(y).toMatchObject({ live: false, endedOn: LEFT });
    expect(yearTotal).toBeGreaterThan(0);
    const home = await familyHome(family, AFTER);
    expect(home.cards).toMatchObject([{ leftOn: LEFT, owed: { amount: yearTotal } }]);
    expect(home.cards[0]!.owed!.what).toMatch(/^Terms? \d/);
    expect(home.toPay).toMatchObject({ amount: yearTotal, by: "2027-12-31" });
    const page = (await childPage(family, child.enrolmentId, AFTER))!;
    expect(page).toMatchObject({ leftOn: LEFT, school: null, timetable: null, canAsk: false });
    expect(page.owed).toEqual(home.cards[0]!.owed);
  });

  it("can ask for nothing, and hears no circular posted after", async () => {
    expect(code(await askLeave(login, { enrolmentId: child.enrolmentId, from: AFTER, to: AFTER, half: false, reason: "x" }, null))).toBe("left"); // prettier-ignore
    expect(code(await askTransport(login, { enrolmentId: child.enrolmentId, kind: "stop", months: 1, note: null } as never))).toBe("not_here"); // prettier-ignore
    expect(code(await askChange(login, { familyId: child.familyId, about: "health", studentId: child.studentId, ask: "x" }))).toBe("left"); // prettier-ignore
    const [after] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(circular)
        .values({
          institutionId: RLC,
          academicYearId: YEAR,
          readers: "parents",
          sender: "management",
          title: `${TAG} after`,
          text: "x",
          postedBy: OFFICER,
          postedAt: new Date("2027-12-02T08:00:00Z"),
        }) // prettier-ignore
        .returning({ id: circular.id }),
    );
    expect((await circularsOfEnrolment(child.enrolmentId)).map((c) => c.id)).not.toContain(after!.id);
    const home = await familyHome({ familyId: child.familyId, name: null }, AFTER);
    expect(home.circulars).toEqual([]);
  });

  it("is still shown when the school owes them, with nothing pending, and gone once even", async () => {
    await p.pay(child, yearTotal + 500);
    const family = { familyId: child.familyId, name: null };
    const home = await familyHome(family, AFTER);
    expect(home.cards).toMatchObject([{ leftOn: LEFT, owed: null }]);
    expect(home.toPay).toBeNull();
    // the office sees the same: at school or money open
    const office = authUserFor(SUPER, "admission_officer", RLC);
    const atSchool = async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${AFTER}T08:00:00Z`) });
      try {
        return (await familiesOf(office, [child.familyId]))[0]?.atSchool;
      } finally {
        vi.useRealTimers();
      }
    };
    expect(await atSchool()).toBe(true);
    // 500 given back: paid up
    await withActor(SUPER, "test", async (tx) => {
      await tx.execute(sql`insert into refund (enrolment_id, institution_id, academic_year_id, term, amount, refunded_on, mode, reference, reason, credit_note_no, before_vat_fils, vat_fils, created_by)
        select id, institution_id, academic_year_id, 1, 500, '2026-12-01', 'pos', 'POS-2', 'Fictional', ${`${TAG}-CN`}, 0, 50000, ${OFFICER} from enrolment where id = ${child.enrolmentId}`);
      await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, refund_id, created_by)
        select enrolment_id, 1, -500, 'refund', id, created_by from refund where credit_note_no = ${`${TAG}-CN`}`);
    });
    expect(await familyYears(child.familyId, AFTER)).toEqual([]);
    expect(await atSchool()).toBeFalsy();
  });

  it("closes the login with the last child: no page, no mail, and the sign-in says so", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${AFTER}T08:00:00Z`) });
    try {
      auth.userId = login;
      expect(await getFamily()).toBeNull();
      expect(await documentStatus(oursRows.letter)).toBe(401);
      await db().execute(sql`update family_login set invited_at = now() where family_id = ${child.familyId}`);
      expect(await askNewPassword(email("leaver"))).toBeNull();
      const form = new FormData();
      form.set("email", email("leaver"));
      form.set("password", "Family-pass-12345");
      const signedOut = auth.signedOut;
      const r = await familySignInAction(undefined, form);
      expect(r).toMatchObject({ ok: false, error: { code: "closed" } });
      expect(auth.signedOut).toBe(signedOut + 1);
      // after Choose password the sentence is the sign-in page's: the page it was chosen on renders again
      const chosen = new FormData();
      chosen.set("token", await withActor(SUPER, "test", (tx) => makeLink(tx, child.familyId, "password")));
      chosen.set("password", "Family-pass-12345");
      chosen.set("confirm", "Family-pass-12345");
      await expect(choosePasswordAction(undefined, chosen)).rejects.toThrow("redirect:/family/sign-in?closed");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a card for each child at each institution", () => {
  it("is the year of today, else the next, else the last one that still owes", () => {
    const year = (o: object) => ({ studentId: "s", institutionId: "i", institutionName: "I", name: "A", live: true, balance: 0, startDate: "2027-04-01", endDate: "2028-03-31", ...o }) as never; // prettier-ignore
    const next = year({ startDate: "2028-04-01", endDate: "2029-03-31" });
    const now = year({});
    expect(cardsOf([next, now], "2027-10-01")).toEqual([now]);
    expect(cardsOf([next], "2027-10-01")).toEqual([next]);
    expect(cardsOf([year({ live: false })], "2027-10-01")).toEqual([]);
    const owing = year({ live: false, balance: 5 });
    expect(cardsOf([owing], "2027-10-01")).toEqual([owing]);
  });
});
