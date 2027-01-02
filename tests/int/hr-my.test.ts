import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAuthUser } from "@/lib/auth/profile";
import type { AuthUser, Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { bell, type BellItem } from "@/lib/db/bell";
import { db } from "@/lib/db/client";
import { slipLines } from "@/lib/db/email";
import { appraisalsOf, pointsOf } from "@/lib/db/hr/appraisals";
import { draftOf, personSlips, salaryMonths, seenIn, slipsOf } from "@/lib/db/hr/salaries";
import { staffRecord } from "@/lib/db/hr/staff";
import { leavesOf } from "@/lib/db/hr/leave";
import { myCirculars } from "@/lib/db/teachers/circulars";
import { myTeacherRemarks } from "@/lib/db/teachers/remarks";
import {
  circular,
  emailSend,
  staffAccess,
  staffEmployment,
  staffExpiryMail,
  staffLeave,
  teacherRemark,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { formatDate, formatMonth } from "@/lib/format";
import { daysAfter, monthBefore } from "@/lib/hr/days";
import {
  addWarningInput,
  fillAppraisalInput,
  finalizeInput,
  paidInput,
  payAdvanceInput,
  startAppraisalInput,
} from "@/lib/validators/hr";
import { readBellTo } from "@/lib/workflows/bell";
import { sendEmail } from "@/lib/workflows/email";
import { postCircular, readCircular } from "@/lib/workflows/teachers/circulars";
import { fillAppraisal, sendBackAppraisal, startAppraisal } from "@/lib/workflows/hr/appraisals";
import { mailEndingPapers } from "@/lib/workflows/hr/expiry";
import { finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { endLeavers } from "@/lib/workflows/hr/leaving";
import { addWarning } from "@/lib/workflows/hr/warnings";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code } from "./forms";
import { advance } from "./october";
import { addFile, cleanStaff, employ, personOf, testStaff } from "./staff";
import { authUserFor } from "./users";

// M18 tasks 10 and 11: a person's own slips, the slip's email, the bell, and the daily run (H12; remaining-portals §1.6,
// §3.7, §3.13; plan decisions 12 and 13).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
const { default: MyPage } = await import("@/app/(staff)/my/page");

/** Every `title` the page gives a part. */
const titles = (node: unknown): string[] => {
  if (Array.isArray(node)) return node.flatMap(titles);
  const props = (node as { props?: { title?: unknown; children?: unknown } } | null)?.props;
  return props ? [...(typeof props.title === "string" ? [props.title] : []), ...titles(props.children)] : [];
};

const RUN = Date.now();
const address = (label: string) => `${label}-${RUN}@example.test`;
const month = monthBefore(today().slice(0, 7));
let a: TestBooks;
let b: TestBooks;
let omar: string;
let lina: string;
const login = {} as Record<"omar" | "coordinator" | "hr" | "accountant", string>;

type Taken = { to: string; subject: string; text: string; attachments?: { filename: string; content: Buffer }[] };
const taken: Taken[] = [];
let refuse = false;
const to = (label: string) => taken.filter((m) => m.to === address(label));

const ok = async (r: Promise<unknown>) => expect(code((await r) as never)).toBe("ok");
const as = (who: keyof typeof login, role: Role): AuthUser & { employmentId: string | null } => ({
  ...authUserFor(login[who], role, a.id),
  employmentId: who === "omar" ? omar : null,
});
const texts = (items: BellItem[]) => items.map((i) => i.text);

beforeAll(async () => {
  useTransport({
    sendMail: async (mail: object) => {
      if (refuse) throw new Error("550 mailbox unavailable");
      taken.push(mail as Taken);
    },
  });
  a = await testBooks("HMA", null);
  b = await testBooks("HMB", null);
  for (const [who, role] of [["omar", "teacher"], ["coordinator", "academic_coordinator"], ["hr", "hr"], ["accountant", "accountant"]] as const) {
    const [u] = await db().execute<{ id: string }>(
      sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${address(who)}, 'authenticated', 'authenticated') returning id`,
    );
    login[who] = u.id;
    await withActor(SUPER, "test", async (tx) => {
      await tx.insert(userProfile).values({ userId: u.id, fullName: `${who} login` }).onConflictDoNothing();
      await tx.insert(staffAccess).values({ userId: u.id, institutionId: a.id, role });
    });
  } // prettier-ignore
  omar = await testStaff(a.id, { fullName: "Omar Example", userId: login.omar, email: address("omar") });
  lina = await testStaff(a.id, { fullName: "Lina Example" }); // neither login nor email
});
beforeEach(() => {
  taken.length = 0;
  refuse = false;
});
afterAll(async () => {
  useTransport(null);
  await db().delete(staffAccess).where(eq(staffAccess.institutionId, a.id));
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // a circular is never deleted
    await tx.execute(
      sql`delete from circular_read where circular_id in (select id from circular where institution_id = ${a.id})`,
    );
    await tx.delete(circular).where(eq(circular.institutionId, a.id));
  });
  await cleanStaff([a.id]);
  await db().execute(sql`delete from auth.users where email like ${`%-${RUN}@example.test`}`);
  await cleanBooks([a.id, b.id]);
});

describe("a salary slip (H12)", () => {
  it("is its owner's once the month is Paid, not before, and nobody else's", async () => {
    expect(await loadAuthUser(login.omar)).toMatchObject({ employmentId: omar });
    const seen = seenIn(await draftOf(a.id, month));
    await ok(finalizeMonth(SUPER, finalizeInput.parse({ institutionId: a.id, month, seen })));
    const [{ id: run }] = (await salaryMonths(a.id, today())).runs;
    const [slip] = await personSlips(omar);
    expect(await slipsOf(slip.lineId)).toMatchObject({ ownerId: null });
    expect(await sendEmail({ kind: "salary_slip", lineId: slip.lineId }, { id: SUPER })).toEqual({ state: "gone" });
    expect(texts(await bell(as("omar", "teacher")))).toEqual([]);

    await ok(markPaid(SUPER, run, paidInput.parse({ paidOn: today() })));
    expect(await slipsOf(slip.lineId)).toMatchObject({ ownerId: login.omar });
    expect(await slipsOf((await personSlips(lina))[0].lineId)).toMatchObject({ ownerId: null }); // she has no login
    expect(await slipsOf(run)).toMatchObject({ ownerId: null }); // everybody's
    expect(await bell(as("omar", "teacher"))).toMatchObject([{ text: `Your salary slip of ${formatMonth(month)}`, href: "/my", fresh: true }]); // prettier-ignore
    expect(texts(await bell(as("hr", "hr")))).toContain(`The salaries of ${formatMonth(month)} are paid`);
  });

  it("goes to whoever has an email, the slip attached, and the mail is on record", async () => {
    const [{ id: run }] = (await salaryMonths(a.id, today())).runs;
    const lineIds = await slipLines(run);
    expect(lineIds).toEqual([(await personSlips(omar))[0].lineId]);
    expect(await sendEmail({ kind: "salary_slip", lineId: lineIds[0] }, { id: SUPER })).toMatchObject({
      state: "sent",
    });
    expect(to("omar")).toMatchObject([
      {
        subject: `Salary slip · ${formatMonth(month)}`,
        attachments: [{ filename: `Salary-slip-Omar-Example-${month}.pdf` }],
      },
    ]);
    expect(to("omar")[0].attachments![0].content.subarray(0, 5).toString()).toBe("%PDF-");
    const rows = await db().select().from(emailSend).where(eq(emailSend.salaryLineId, lineIds[0]));
    expect(rows).toMatchObject([{ kind: "salary_slip", toAddress: address("omar"), status: "sent", sentBy: SUPER }]);
  });
});

describe("the bell (§1.6)", () => {
  it("is read up to the item opened; something newer is new again", async () => {
    const me = as("omar", "teacher");
    const [slip] = await bell(me);
    await readBellTo(me.id, slip.at);
    expect((await bell(me)).map((i) => i.fresh)).toEqual([false]);
    const warning = addWarningInput.parse({ employmentId: omar, givenOn: today(), reason: "Late three times" });
    await ok(addWarning(SUPER, warning));
    expect((await bell(me)).map((i) => [i.text, i.fresh])).toEqual([
      [`A warning of ${formatDate(today())}`, true],
      [slip.text, false],
    ]);
    await readBellTo(me.id, (await bell(me))[0].at);
    await readBellTo(me.id, slip.at); // an older one opened after it
    expect((await bell(me)).map((i) => i.fresh)).toEqual([false, false]);
  });

  it("puts My warnings on My page only for a person who has one", async () => {
    const parts = async (employmentId: string) => {
      session.user = { ...as("omar", "teacher"), employmentId, fullName: "Test", email: null };
      return titles(await MyPage({ searchParams: Promise.resolve({}) }));
    };
    expect(await parts(omar)).toContain("My warnings"); // warned above
    const without = await parts(lina);
    expect(without).toContain("My appraisals");
    expect(without).not.toContain("My warnings");
  });

  it("asks whoever fills in an appraisal, then HR, then them again when it comes back", async () => {
    const months = { from: `${month}`, to: `${month}` };
    await ok(startAppraisal(SUPER, startAppraisalInput.parse({ employmentId: omar, ...months })));
    const coordinator = as("coordinator", "academic_coordinator");
    expect(await bell(coordinator)).toMatchObject([{ text: "Fill in Omar Example's appraisal" }]);
    expect(texts(await bell(as("hr", "hr"))).join()).not.toContain("Omar Example's appraisal");
    const [x] = await appraisalsOf(omar);
    expect((await bell(coordinator))[0].href).toBe(`/hr/appraisals/${x.id}`);
    const points = await pointsOf(a.id, x.held);
    const marks = fillAppraisalInput.parse({
      marks: Object.fromEntries(points.map((p) => [p.id, 4])),
      wentWell: "Calm in class.",
      improve: "Plans on time.",
    });
    await ok(fillAppraisal(coordinator, x.id, marks));
    expect(await bell(coordinator)).toEqual([]);
    expect(texts(await bell(as("hr", "hr")))).toContain("To finish: Omar Example's appraisal, filled in by coordinator login"); // prettier-ignore
    await ok(sendBackAppraisal(SUPER, x.id, { note: "Say more." }));
    expect(texts(await bell(coordinator))).toEqual(["Omar Example's appraisal came back to you"]);
    expect(texts(await bell(as("omar", "teacher"))).join()).not.toContain("appraisal"); // not finished yet
  });

  it("tells the accountant of an advance to pay out, and HR once it is paid", async () => {
    const id = await advance(a.id, omar, "500", 1, today().slice(0, 7));
    const [item] = await bell(as("accountant", "accountant"));
    expect(item).toMatchObject({ text: "Salary advance to pay out: Omar Example, 500.00", href: `/accounts/owed?institution=${a.id}&pay=${id}` }); // prettier-ignore
    const paidOut = "The advance of 500.00 to Omar Example is paid out";
    expect(texts(await bell(as("hr", "hr")))).not.toContain(paidOut);
    await ok(payAdvance(SUPER, id, payAdvanceInput.parse({ date: today() })));
    expect(await bell(as("accountant", "accountant"))).toEqual([]);
    expect(texts(await bell(as("hr", "hr")))).toContain(paidOut);
  });
});

describe("a teacher's own page (T11)", () => {
  it("has their remarks and leave and nobody else's; without the Teacher role there are no remarks", async () => {
    const [mine, hers] = [await personOf(omar), await personOf(lina)];
    const day = today();
    await withActor(SUPER, "test", async (tx) => {
      const remark = { institutionId: a.id, kind: "remark" as const, addedBy: SUPER };
      await tx.insert(teacherRemark).values([
        { ...remark, staffId: mine, text: "Mine." },
        { ...remark, staffId: hers, text: "Hers." },
      ]);
      await tx.insert(staffLeave).values([
        { employmentId: omar, fromDate: day, toDate: day, halfDay: true },
        { employmentId: lina, fromDate: day, toDate: day },
      ]);
    });
    const remarks = await myTeacherRemarks(as("omar", "teacher"), mine);
    expect(remarks?.map((r) => r.text)).toEqual(["Mine."]);
    expect(remarks![0]).not.toHaveProperty("addedBy");
    expect(await myTeacherRemarks(as("hr", "hr"), mine)).toBeNull();
    expect(await leavesOf(omar, { from: day, to: day })).toMatchObject([
      { employmentId: omar, half: true, long: false },
    ]);
  });
  it("says New on a teachers' circular until that reader opens it, and lists no parents' one", async () => {
    await yearAt(a.id);
    const boss = as("coordinator", "academic_coordinator");
    const fields = { institutionId: a.id, text: "Read this.", gradeIds: [], divisionIds: [], link: null };
    await ok(postCircular(boss, { ...fields, readers: "teachers", title: "Staff meeting" }, null));
    await ok(postCircular(boss, { ...fields, readers: "parents", scope: "all", title: "Sports day" }, null));
    const rows = async (who: AuthUser) => (await myCirculars(who))!.rows;
    const me = as("omar", "teacher");
    const peer = authUserFor(login.hr, "teacher", a.id); // another teacher there, who has not opened it
    expect((await rows(me)).map((c) => [c.title, c.fresh])).toEqual([["Staff meeting", true]]);
    const [{ id }] = await rows(me);
    await ok(readCircular(me, id));
    await ok(readCircular(me, id)); // opening it again is no error
    expect((await rows(me))[0]!.fresh).toBe(false);
    expect((await rows(peer))[0]!.fresh).toBe(true);
    const [parents] = await db()
      .select({ id: circular.id })
      .from(circular)
      .where(and(eq(circular.institutionId, a.id), eq(circular.readers, "parents")));
    expect(code(await readCircular(me, parents!.id))).toBe("not_found");
    expect(await myCirculars(as("hr", "hr"))).toBeNull();
  });
});

describe("the daily run (ADR-047)", () => {
  const told = () =>
    db()
      .select()
      .from(staffExpiryMail)
      .where(inArray(staffExpiryMail.employmentId, [omar, lina]));
  it("writes to HR once for each step a document reaches, and again the next day when the mail failed", async () => {
    const [ends, over] = [daysAfter(today(), 45), daysAfter(today(), -1)];
    await withActor(SUPER, "test", async (tx) => {
      await addFile(tx, omar, { kind: "visa", expiresOn: ends });
      await tx.update(staffEmployment).set({ contractEnds: over }).where(eq(staffEmployment.id, lina));
    });
    refuse = true;
    await mailEndingPapers(today());
    expect([to("hr"), await told()]).toEqual([[], []]);
    refuse = false;
    await mailEndingPapers(today());
    expect(to("hr")).toHaveLength(1);
    expect(to("hr")[0].text).toContain(`Lina Example's contract ended on ${formatDate(over)}.\nOmar Example's visa ends on ${formatDate(ends)}.`); // prettier-ignore
    await mailEndingPapers(today()); // twice on one day
    await mailEndingPapers(daysAfter(today(), 1));
    expect(to("hr")).toHaveLength(1);
    await mailEndingPapers(daysAfter(today(), 20)); // days were missed: 25 left
    expect(to("hr")).toHaveLength(2);
    expect(to("hr")[1].text).not.toContain("Lina");
    expect((await told()).map((t) => [t.paper, t.step]).sort()).toEqual([["contract", "expired"], ["visa", "30"], ["visa", "60"]]); // prettier-ignore
    const here = and(eq(emailSend.kind, "staff_expiry"), eq(emailSend.institutionId, a.id));
    expect((await db().select().from(emailSend).where(here)).map((m) => m.status).sort()).toEqual(["failed", "sent", "sent"]); // prettier-ignore
  });

  it("ends a leaver's work the day after the last one, and only theirs", async () => {
    const last = (id: string, lastDay: string) =>
      withActor(SUPER, "test", (tx) =>
        tx.update(staffEmployment).set({ lastDay, leavingReason: "resigned" }).where(eq(staffEmployment.id, id)),
      );
    await last(omar, today());
    await last(lina, today());
    await endLeavers(today()); // it is still their last day
    const active = async () =>
      (
        await db()
          .select()
          .from(staffEmployment)
          .where(inArray(staffEmployment.id, [omar, lina]))
      ).map((m) => m.isActive);
    expect(await active()).toEqual([true, true]);
    await endLeavers(daysAfter(today(), 1));
    await endLeavers(daysAfter(today(), 1));
    expect(await active()).toEqual([false, false]);
    expect(await db().select().from(staffAccess).where(eq(staffAccess.userId, login.omar))).toEqual([]);
    expect(await db().select().from(staffAccess).where(eq(staffAccess.userId, login.hr))).toHaveLength(1);
  });
});

describe("after a move to the other institution (H12)", () => {
  it("the slips of the employment before stay the person's, under its institution", async () => {
    const [slip] = await personSlips(omar);
    const started = daysAfter(today(), 1);
    const moved = await withActor(SUPER, "test", async (tx) =>
      employ(tx, await personOf(omar, tx), b.id, { joinedOn: started }),
    );
    expect(await personSlips(moved)).toEqual([]); // this employment has none of its own yet
    // each earlier employment is a list of its own, one from before Raiz too, which has only its dates
    const before = { joinedOn: "2018-09-01", lastDay: "2019-08-31", leavingReason: "moved" as const, isActive: false };
    await withActor(SUPER, "test", async (tx) =>
      tx.insert(staffEmployment).values({ staffId: await personOf(omar, tx), institutionId: b.id, ...before }),
    );
    const { employments } = (await staffRecord(moved))!;
    expect(employments.map((e) => [e.institutionId, e.lastDay, e.beforeRaiz])).toEqual([
      [b.id, null, false],
      [a.id, today(), false],
      [a.id, "2020-06-30", false],
      [b.id, "2019-08-31", true],
    ]);
    expect(await personSlips(employments[1].id)).toEqual([slip]);
    expect(await slipsOf(slip.lineId)).toMatchObject({ institutionId: a.id, ownerId: login.omar });
  });
});
