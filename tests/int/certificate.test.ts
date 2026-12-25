// Stage 5 task 7.1 (Y10, gaps 14, 22, 23, 25; Q42 B): the leaving certificate made by itself, its number, its new
// versions, and its mail once the child owes nothing. A stand-in mailbox; 2028–2029 is made for both institutions.
import "./setup";
import { authUserFor } from "./users";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { leftBalance } from "@/lib/db/collection";
import { familyYears } from "@/lib/db/family/children";
import { certificateCounter, document, emailSend, enrolment, grade, institution, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { buildCertificate, type CertificateSnapshot } from "@/lib/documents/certificate";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { useTransport } from "@/lib/email/mailer";
import { formatClass } from "@/lib/format";
import { recordInputs } from "@/lib/validators/students";
import { sendCertificates } from "@/lib/workflows/certificates";
import { sendEmail } from "@/lib/workflows/email";
import { changeStatus, saveStudentSection } from "@/lib/workflows/students";
import { SUPER } from "./books";
import type { Child } from "./family-portal";
import { OFFICER, RLC, RZG } from "./forms";
import { AUTUMN, nextYear } from "./next-year";

const auth = vi.hoisted(() => ({ familyId: "", staff: null as unknown }));
vi.mock("@/lib/auth/family", async (real) => ({
  ...(await real<typeof import("@/lib/auth/family")>()),
  getFamily: async () => ({ familyId: auth.familyId }),
}));
vi.mock("@/lib/auth", () => ({ getUser: async () => auth.staff }));
// no Storage key in CI: every image is missing, and the pages print without it
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: { from: () => ({ download: async () => ({ data: null, error: new Error("none") }) }) },
  }),
}));
// built after the number is taken, so one test fails it to see the number given back
vi.mock("@/lib/documents/certificate", async (real) => {
  const m = await real<typeof import("@/lib/documents/certificate")>();
  return { ...m, buildCertificate: vi.fn(m.buildCertificate) };
});
const familyRoute = await import("@/app/api/family/documents/[id]/route");
const staffRoute = await import("@/app/api/documents/[id]/route");

const TAG = `s5tc-${Date.now()}`;
const y = nextYear(TAG);
const p = y.p;
const LEFT = "2027-05-01"; // inside 2027–2028, so the child came, and April and May are charged
const BACK = "2027-06-01";
const AGAIN = "2027-08-01";
/** Years made by `yearBefore`, whose documents and mails the portal's cleanup does not know. */
const oldPlaces: string[] = [];

type Mail = { to: string; subject: string; attachments?: { filename: string; content: Buffer }[] };
const taken: Mail[] = [];
let refuse: (to: string) => boolean = () => false;
const stub = {
  sendMail: async (mail: object) => {
    const m = mail as Mail;
    if (refuse(m.to)) throw new Error("550 mailbox unavailable");
    taken.push(m);
  },
};

beforeAll(async () => {
  await y.setup();
}, 60_000);
beforeEach(() => {
  taken.length = 0;
  refuse = () => false;
  useTransport(stub);
});
afterAll(async () => {
  useTransport(null);
  if (oldPlaces.length)
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // never deleted
      await tx.delete(emailSend).where(inArray(emailSend.enrolmentId, oldPlaces));
      await tx.delete(document).where(inArray(document.enrolmentId, oldPlaces));
    });
  await y.cleanup(); // the counter stays where it is: it never goes down
});

const email = (who: string) => y.at(who);
const admit = (who: string, over: Record<string, unknown> = {}) =>
  p.admit(email(who), { studentName: `${who} ${TAG}`, ...over });
const enrol = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const studentOf = async (c: Child) => (await db().select().from(student).where(eq(student.id, c.studentId)))[0]!;
const change = async (enrolmentId: string, status: "withdrawn" | "approved", day: string, reason: string | null) =>
  changeStatus(OFFICER, {
    id: enrolmentId,
    version: (await enrol(enrolmentId)).version,
    status,
    effectiveDate: day,
    reason,
  });
const leave = (c: Child, day = LEFT, reason = "Fictional move") => change(c.enrolmentId, "withdrawn", day, reason);
const comeBack = (c: Child, day = BACK) => change(c.enrolmentId, "approved", day, null);
/** What a child owes is paid straight at the database: from then they owe nothing. */
async function settle(c: Child) {
  await p.pay(c, await leftBalance(c.enrolmentId));
  expect(await leftBalance(c.enrolmentId)).toBe(0);
}
const certificates = (enrolmentId: string) =>
  db()
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, enrolmentId), eq(document.kind, "leaving_certificate")))
    .orderBy(asc(document.version));
const snapshot = (d: { snapshot: unknown }) => d.snapshot as CertificateSnapshot;
const valueOf = (d: { snapshot: unknown }, label: string) => snapshot(d).rows.find((r) => r.label === label)?.value;
const counter = async (institutionId: string) =>
  (await db().select().from(certificateCounter).where(eq(certificateCounter.institutionId, institutionId)))[0]?.last ??
  0;
const numbered = (code: string, n: number) => `${code}-TC-${String(n).padStart(4, "0")}`;
const mailsTo = (...addresses: string[]) => taken.filter((m) => addresses.includes(m.to));
const sends = (enrolmentId: string) =>
  db()
    .select()
    .from(emailSend)
    .where(and(eq(emailSend.enrolmentId, enrolmentId), eq(emailSend.kind, "leaving_certificate")))
    .orderBy(asc(emailSend.sentAt), asc(emailSend.toAddress));
const run = () => sendCertificates({ left: 40 });

/** The office's save of the Student section behind the switch, with this name. */
async function rename(c: Child, studentName: string) {
  const s = await studentOf(c);
  const input = recordInputs.student.parse({
    version: s.version,
    studentName,
    dob: s.dob,
    gender: s.gender,
    nationalityState: s.nationalityState,
    emiratesId: s.emiratesId ?? "",
    emiratesIdValidTo: s.emiratesIdValidTo ?? "",
    mobile: s.mobile,
    whatsapp: s.whatsapp ?? "",
  });
  expect(await saveStudentSection(OFFICER, c.enrolmentId, "student", input)).toEqual({ ok: true });
}

describe("the certificate a leaving makes", () => {
  it("is made by the withdrawal: version 1, numbered, with the nine rows in the drawn order", async () => {
    const c = await admit("Aisha");
    const before = await counter(RLC);
    expect(await leave(c)).toEqual({ ok: true, certificate: c.enrolmentId });

    const [made, ...more] = await certificates(c.enrolmentId);
    expect(more).toEqual([]);
    expect(made).toMatchObject({ version: 1, reason: "leaving" });
    expect(snapshot(made!).number).toBe(numbered("RLC", before + 1));
    expect(snapshot(made!).date).toBe("1 May 2027");
    expect(snapshot(made!).rows).toEqual([
      { label: "Name", value: `Aisha ${TAG}` },
      { label: "Admission number", value: (await studentOf(c)).admissionNo },
      { label: "Date of birth", value: "4 March 2015" },
      { label: "Nationality", value: "Indian, Kerala" },
      { label: "Parent", value: "Fictional Father" },
      { label: "Joined", value: "1 April 2027" }, // admitted the winter before: the year's first day
      { label: "Last class", value: `${formatClass("GRADE-7")}, 2027 to 2028` },
      { label: "Left on", value: "1 May 2027" },
      { label: "Reason", value: "Fictional move" },
    ]);
  }, 30_000);

  it("is not made when next year's place alone is given up, and this year's stays", async () => {
    const c = await y.child("Bilal");
    await y.approve(await y.answer(c, "Bilal"));
    const later = (await y.nextPlace(c))!;
    const before = await counter(RLC);

    expect(await change(later.id, "withdrawn", AUTUMN, "Fictional move")).toEqual({ ok: true });
    expect(await certificates(c.enrolmentId)).toEqual([]);
    expect(await certificates(later.id)).toEqual([]);
    expect(await counter(RLC)).toBe(before);
    expect((await enrol(c.enrolmentId)).status).toBe("approved");
  }, 30_000);

  it("is numbered without a gap, each institution by its own count", async () => {
    const [a, b] = [await admit("Chloe"), await admit("Dana")];
    const global = await p.atGlobal(email("Elia"));
    const [rlc, rzg] = [await counter(RLC), await counter(RZG)];
    for (const c of [a, global, b]) expect((await leave(c)).ok).toBe(true);

    const no = async (c: Child) => snapshot((await certificates(c.enrolmentId))[0]!).number;
    expect(await no(a)).toBe(numbered("RLC", rlc + 1));
    expect(await no(b)).toBe(numbered("RLC", rlc + 2));
    expect(await no(global)).toBe(numbered("RZG", rzg + 1));
  }, 60_000);

  it("gives its number back when the withdrawal fails after taking it", async () => {
    const c = await admit("Faris");
    const before = await counter(RLC);
    vi.mocked(buildCertificate).mockImplementationOnce(() => {
      throw new Error("forced after the number");
    });
    await expect(leave(c)).rejects.toThrow("forced after the number");
    expect(await counter(RLC)).toBe(before);
    expect((await enrol(c.enrolmentId)).status).toBe("approved");
    expect(await certificates(c.enrolmentId)).toEqual([]);

    expect((await leave(c)).ok).toBe(true);
    expect(snapshot((await certificates(c.enrolmentId))[0]!).number).toBe(numbered("RLC", before + 1));
  }, 30_000);

  it("gets version 2 with the same number when a child back in the same year leaves again", async () => {
    const c = await admit("Hana");
    await leave(c);
    const [first] = await certificates(c.enrolmentId);
    const after = await counter(RLC);
    expect((await comeBack(c)).ok).toBe(true);
    expect((await leave(c, AGAIN, "Fictional second move")).ok).toBe(true);

    const [, second, ...more] = await certificates(c.enrolmentId);
    expect(more).toEqual([]);
    expect(second).toMatchObject({ version: 2, reason: "leaving" });
    expect(snapshot(second!).number).toBe(snapshot(first!).number);
    expect(snapshot(second!).date).toBe("1 August 2027");
    expect(valueOf(second!, "Left on")).toBe("1 August 2027");
    expect(valueOf(second!, "Reason")).toBe("Fictional second move");
    expect(await counter(RLC)).toBe(after);
  }, 30_000);

  it("is corrected with who the child is, and with nothing else", async () => {
    const c = await admit("Idris");
    await leave(c);
    const [first] = await certificates(c.enrolmentId);

    await rename(c, `Idris Corrected ${TAG}`);
    const [, second] = await certificates(c.enrolmentId);
    expect(second).toMatchObject({ version: 2, reason: "change" });
    expect(snapshot(second!)).toEqual({
      ...snapshot(first!),
      rows: snapshot(first!).rows.map((r) => (r.label === "Name" ? { ...r, value: `Idris Corrected ${TAG}` } : r)),
    });

    await rename(c, `Idris Corrected ${TAG}`); // saved again, nothing changed
    expect(await certificates(c.enrolmentId)).toHaveLength(2);

    // a renamed institution and grade reach the letter, not the certificate; undone by the rollback
    const { gradeId } = await enrol(c.enrolmentId);
    await expect(
      withActor(SUPER, "test", async (tx) => {
        const count = async () =>
          (await tx.select({ kind: document.kind }).from(document).where(eq(document.enrolmentId, c.enrolmentId))).map(
            (d) => d.kind,
          );
        const was = await count();
        await tx.update(institution).set({ name: "Fictional Renamed" }).where(eq(institution.id, RLC));
        await tx.update(grade).set({ name: TAG }).where(eq(grade.id, gradeId));
        await refreshDocumentsIn(tx, inScope.student(c.studentId, RLC));
        const now = await count();
        const of = (list: string[], kind: string) => list.filter((k) => k === kind).length;
        expect(of(now, "admission_letter")).toBe(of(was, "admission_letter") + 1);
        expect(of(now, "leaving_certificate")).toBe(2);
        throw new Error("undo");
      }),
    ).rejects.toThrow("undo");
  }, 30_000);

  it("is not made for a child who never came", async () => {
    const c = await admit("Jana");
    const before = await counter(RLC);
    expect(await leave(c, "2027-02-01")).toEqual({ ok: true }); // before the year's first day
    expect(await certificates(c.enrolmentId)).toEqual([]);
    expect(await counter(RLC)).toBe(before);
  }, 30_000);

  it("is for the last completed year when the place after it is given up before it begins", async () => {
    const c = await admit("Kian");
    const old = await p.yearBefore(c);
    oldPlaces.push(old);
    expect(await leave(c, "2027-02-01")).toEqual({ ok: true, certificate: old });
    // back, renamed meanwhile, and given up again before it began: that leaving has its certificate, as printed
    expect((await comeBack(c, "2027-02-02")).ok).toBe(true);
    await rename(c, `Kian Corrected ${TAG}`);
    expect(await leave(c, "2027-02-03")).toEqual({ ok: true });
    expect(await certificates(old)).toHaveLength(1);

    expect(await certificates(c.enrolmentId)).toEqual([]);
    const [made] = await certificates(old);
    expect(made).toMatchObject({ version: 1, reason: "leaving" });
    expect(valueOf(made!, "Last class")).toBe(`${formatClass("GRADE-7")}, 2025 to 2026`);
    expect(valueOf(made!, "Joined")).toBe("1 April 2025");
    expect(valueOf(made!, "Left on")).toBe("1 December 2026");
    expect(valueOf(made!, "Reason")).toBe("Fictional move");
  }, 30_000);
});

describe("the family's copy (Q42 B)", () => {
  it("waits while the child owes, then is mailed once to the login email and the mother's", async () => {
    const mother = email("LinaMother");
    const c = await admit("Lina", { motherEmail: mother });
    const to = [email("Lina"), mother];
    await leave(c);
    const [made] = await certificates(c.enrolmentId);
    const job = { kind: "leaving_certificate", enrolmentId: c.enrolmentId } as const;

    expect(await leftBalance(c.enrolmentId)).toBeGreaterThan(0); // April, May and the one-time fees
    const [year] = await familyYears(c.familyId, LEFT);
    expect(year).toMatchObject({ enrolmentId: c.enrolmentId, certificate: false });
    auth.familyId = c.familyId;
    auth.staff = authUserFor(OFFICER, "admission_officer", RLC);
    const get = async (route: typeof familyRoute, id: string) =>
      (await route.GET(new NextRequest(`http://localhost/api/documents/${id}`), { params: Promise.resolve({ id }) }))
        .status;
    const [letter] = await db()
      .select()
      .from(document)
      .where(and(eq(document.enrolmentId, c.enrolmentId), eq(document.kind, "admission_letter")))
      .orderBy(sql`${document.version} desc`);
    expect(await get(familyRoute, letter!.id)).toBe(200); // the family is let in; only the certificate waits
    expect(await get(familyRoute, made!.id)).toBe(404);
    const served = await staffRoute.GET(new NextRequest(`http://localhost/api/documents/${made!.id}`), {
      params: Promise.resolve({ id: made!.id }),
    });
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("application/pdf");

    expect(await sendEmail(job, null)).toEqual({ state: "gone" });
    await run();
    expect(mailsTo(...to)).toEqual([]);
    expect(await sends(c.enrolmentId)).toEqual([]);

    await settle(c);
    expect((await familyYears(c.familyId, LEFT))[0]).toMatchObject({ certificate: true });
    // nothing is owed any more: the parent opens it, on the day the child left (the route reads the clock)
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${LEFT}T08:00:00Z`) });
    try {
      expect(await get(familyRoute, made!.id)).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    taken.length = 0;
    const first = { left: 40 };
    await sendCertificates(first);
    expect(first.left).toBe(40 - taken.length);
    expect(mailsTo(...to).map((m) => m.to)).toEqual(to);
    for (const m of mailsTo(...to)) {
      expect(m.attachments!.map((a) => a.filename)).toEqual([`leaving-certificate-${snapshot(made!).number}.pdf`]);
      expect(m.attachments![0]!.content.subarray(0, 5).toString()).toBe("%PDF-");
    }
    const rows = await sends(c.enrolmentId);
    expect(rows).toHaveLength(2);
    for (const r of rows)
      expect(r).toMatchObject({
        status: "sent",
        documentId: made!.id,
        enrolmentId: c.enrolmentId,
        familyId: c.familyId,
      });
    expect(rows.map((r) => r.toAddress).sort()).toEqual([...to].sort());

    taken.length = 0;
    await run();
    expect(mailsTo(...to)).toEqual([]);
  }, 60_000);

  it("is sent once by two runs at the same time", async () => {
    const c = await admit("Maya");
    await leave(c);
    await settle(c);
    await Promise.all([run(), run()]);
    expect(mailsTo(email("Maya"))).toHaveLength(1);
    expect(await sends(c.enrolmentId)).toHaveLength(1);
  }, 60_000);

  it("is tried again after a refusal, is not mailed for a correction, and is for a second leaving", async () => {
    const [a, b] = [await admit("Nora"), await admit("Omar")];
    const [toA, toB] = [email("Nora"), email("Omar")];
    for (const c of [a, b]) {
      await leave(c);
      await settle(c);
    }
    const statuses = async () => (await sends(a.enrolmentId)).map((r) => r.status);

    refuse = (to) => to === toA;
    await run(); // Nora first, as the older of the two never tried; the refusal ends the run
    expect(await statuses()).toEqual(["failed"]);
    expect(await sends(b.enrolmentId)).toEqual([]);

    refuse = () => false;
    taken.length = 0;
    await run();
    expect(mailsTo(toA, toB).map((m) => m.to)).toEqual([toB, toA]); // the refused one after the one never tried
    expect(await statuses()).toEqual(["failed", "sent"]);

    await rename(a, `Nora Corrected ${TAG}`);
    expect(await certificates(a.enrolmentId)).toHaveLength(2);
    taken.length = 0;
    await run();
    expect(mailsTo(toA)).toEqual([]);

    expect((await comeBack(a)).ok).toBe(true);
    expect((await leave(a, AGAIN)).ok).toBe(true);
    await settle(a); // June is charged too now
    taken.length = 0;
    await run();
    const latest = (await certificates(a.enrolmentId)).at(-1)!;
    expect(latest).toMatchObject({ version: 3, reason: "leaving" });
    expect(mailsTo(toA).map((m) => m.attachments![0]!.filename)).toEqual([
      `leaving-certificate-${snapshot(latest).number}-v3.pdf`,
    ]);
  }, 90_000);

  it("is not mailed to a child who is back", async () => {
    const c = await admit("Pia");
    await leave(c);
    expect((await comeBack(c)).ok).toBe(true);
    await settle(c); // owes nothing, so only the return holds the mail back
    expect(await sendEmail({ kind: "leaving_certificate", enrolmentId: c.enrolmentId }, null)).toEqual({
      state: "gone",
    });
    await run();
    expect(mailsTo(email("Pia"))).toEqual([]);
    expect(await sends(c.enrolmentId)).toEqual([]);
  }, 30_000);
});
