import "./setup";
import { rolesFor } from "./users";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { bell } from "@/lib/db/bell";
import { db } from "@/lib/db/client";
import { waitingChanges } from "@/lib/db/families";
import { document, emailSend, enrolment, family, familyRequest, guardian, student } from "@/lib/db/schema";
import { useTransport } from "@/lib/email/mailer";
import { approveApplication } from "@/lib/workflows/approve";
import { askChange, takeBackChange } from "@/lib/workflows/family/requests";
import { familyOf } from "./family";
import { fixtures, gradeId, OFFICER, RLC, RZG } from "./forms";

// Stage 4 task 3.5: what a family asks and the office's answer, through the real actions. No parent screen yet, so the
// request is made by the workflow.
const session = vi.hoisted(() => ({ user: null as unknown }));
const after = vi.hoisted(() => ({ jobs: [] as Promise<unknown>[] }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void after.jobs.push(fn()) }));
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: { from: () => ({ download: async () => ({ data: null, error: new Error("none") }) }) },
  }),
}));
const actions = await import("@/lib/actions/families");

const TAG = `s4ask-${Date.now()}`;
const PARENT = `parent.${TAG}@example.com`;
const officer = (institutionId: string, role: "admission_officer" | "accountant" = "admission_officer") => {
  session.user = {
    id: OFFICER,
    ...rolesFor(role, [institutionId]),
    isActive: true,
    institutionIds: [institutionId],
    fullName: "Fictional",
    email: null,
    employmentId: null,
  } satisfies SessionUser;
  return session.user as SessionUser;
};
const fd = (o: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(o)) form.set(k, v);
  return form;
};
const taken: { to: string; subject: string; text: string }[] = [];
const settled = async () => void (await Promise.all(after.jobs.splice(0)));

const f = fixtures(TAG);
const PARENT_USER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
let familyId = "";
type Child = { studentId: string; enrolmentId: string };
let children: Child[] = [];

async function admitted(over: Record<string, unknown>) {
  const id = await f.submit({ email: PARENT, fatherMobile: "+971 50 000 0101", ...over });
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return { studentId: e!.studentId, enrolmentId: e!.id };
}

beforeAll(async () => {
  useTransport({ sendMail: async (m: object) => void taken.push(m as (typeof taken)[number]) });
  children = [
    await admitted({}),
    await admitted({}),
    await admitted({ institutionId: RZG, gradeId: await gradeId("KG-1"), dob: "2022-05-01" }),
  ];
  familyId = await familyOf(children[0]!.studentId);
});

afterAll(async () => {
  useTransport(null);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(familyRequest).where(eq(familyRequest.familyId, familyId));
    await tx.delete(emailSend).where(eq(emailSend.familyId, familyId));
  });
  await f.cleanup();
});

const familyRow = async () => (await db().select().from(family).where(eq(family.id, familyId)))[0]!;
const fatherRow = async () =>
  (
    await db()
      .select()
      .from(guardian)
      .where(and(eq(guardian.familyId, familyId), eq(guardian.relation, "father")))
  )[0]!;
const childRow = async (id: string) => (await db().select().from(student).where(eq(student.id, id)))[0]!;
const requestRow = async (id: string) => (await db().select().from(familyRequest).where(eq(familyRequest.id, id)))[0]!;
const versions = async () =>
  Promise.all(
    children.map(
      async (c) =>
        (
          await db()
            .select({ v: document.version })
            .from(document)
            .where(and(eq(document.enrolmentId, c.enrolmentId), eq(document.kind, "admission_letter")))
            .orderBy(desc(document.version))
        )[0]!.v,
    ),
  );
async function asked(about: "contacts" | "health", child = children[0]!, text = "Please change it") {
  const r = await askChange(
    PARENT_USER,
    about === "health" ? { familyId, about, studentId: child.studentId, ask: text } : { familyId, about, ask: text },
  );
  if (!r.ok) throw new Error(r.error.message);
  const rows = await db()
    .select()
    .from(familyRequest)
    .where(eq(familyRequest.familyId, familyId))
    .orderBy(desc(familyRequest.askedAt));
  return rows[0]!.id;
}
const contacts = async (over: Record<string, string> = {}) =>
  fd({
    about: "contacts",
    familyVersion: String((await familyRow()).version),
    fatherMobile: "+971 50 000 0120",
    fatherWhatsapp: "",
    fatherEmail: "",
    motherMobile: "",
    motherWhatsapp: "",
    motherEmail: "",
    villaDetails: (await familyRow()).villaDetails!,
    ...over,
  });

describe("a change of phone, for three children at two institutions", () => {
  let id = "";
  it("waits once, in the list and the bell of either office, and nobody else's", async () => {
    id = await asked("contacts", children[0], "My new number is +971 50 000 0120.");
    expect(await askChange(PARENT_USER, { familyId, about: "contacts", ask: "Again" })).toMatchObject({
      error: { message: "A request about this is waiting already." },
    });
    for (const at of [RLC, RZG]) {
      const u = officer(at);
      expect((await waitingChanges(u)).map((r) => [r.id, r.children.length])).toEqual([[id, 3]]);
      expect((await bell(u)).find((i) => i.key === `family:${id}`)!.href).toBe(`/families?answer=${id}`);
    }
    const accountant = officer(RLC, "accountant");
    expect(await waitingChanges(accountant)).toEqual([]);
    expect(await actions.answerChangeAction(id, undefined, await contacts())).toMatchObject({
      error: { code: "not_found" },
    });
  });

  it("is saved for every child and answered; new papers for the saving institution's alone (Q17)", async () => {
    officer(RLC);
    await db().update(enrolment).set({ transportOptIn: true, pickupPoint: "Gate" }).where(eq(enrolment.id, children[1]!.enrolmentId)); // prettier-ignore
    const before = await versions();
    taken.length = 0;
    expect(await actions.answerChangeAction(id, undefined, await contacts({ villaDetails: "Villa 77" }))).toMatchObject(
      {
        ok: true,
      },
    );
    await settled();
    expect((await fatherRow()).mobile).toBe("+971500000120");
    expect((await familyRow()).villaDetails).toBe("Villa 77");
    const now = await versions();
    expect(now).toEqual([before[0]! + 1, before[1]! + 1, before[2]]);
    // a new home is on the transport coordinator's list
    expect((await db().select().from(enrolment).where(eq(enrolment.id, children[1]!.enrolmentId)))[0]).toMatchObject({
      transportCheck: "address",
    });
    expect(await requestRow(id)).toMatchObject({ outcome: "answered", answeredBy: OFFICER });
    expect(taken.map((m) => m.to)).toContain(PARENT);
    expect(taken[0]!.subject).toBe("Your change request is done");
    expect(taken[0]!.text).toContain("Raiz Learning Centre has answered");
    const mails = await db().select().from(emailSend).where(eq(emailSend.familyId, familyId));
    expect(mails.filter((m) => m.kind === "family_answered").length).toBeGreaterThan(0);
    expect(await waitingChanges(officer(RLC))).toEqual([]);
  });
});

describe("health is one child's", () => {
  const health = (id: string, child: Child, note: string) =>
    childRow(child.studentId).then((s) =>
      actions.answerChangeAction(
        id,
        undefined,
        fd({
          about: "health",
          studentVersion: String(s.version),
          healthConditions: "",
          healthAllergies: note,
          healthMedication: "",
          healthNotes: "",
        }),
      ),
    );

  it("is answered by the office that holds that child, for that child alone", async () => {
    const id = await asked("health", children[2]);
    officer(RLC);
    expect(await waitingChanges(officer(RLC))).toEqual([]);
    expect(await health(id, children[2]!, "Peanuts")).toMatchObject({ error: { code: "not_found" } });
    officer(RZG);
    expect(await health(id, children[2]!, "Peanuts")).toMatchObject({ ok: true });
    await settled();
    expect((await childRow(children[2]!.studentId)).healthAllergies).toBe("Peanuts");
    expect((await childRow(children[0]!.studentId)).healthAllergies).not.toBe("Peanuts");
  });

  it("is declined with its reason, which the family gets", async () => {
    const id = await asked("health");
    officer(RLC);
    expect(await actions.declineChangeAction(id, undefined, fd({ reason: " " }))).toMatchObject({
      error: { message: "Give a reason for the parent" },
    });
    taken.length = 0;
    expect(await actions.declineChangeAction(id, undefined, fd({ reason: "Bring the doctor's note" }))).toMatchObject({
      ok: true,
    });
    await settled();
    expect(await requestRow(id)).toMatchObject({ outcome: "declined", answerReason: "Bring the doctor's note" });
    expect(taken[0]!.text).toContain("Reason: Bring the doctor's note");
  });

  it("is taken back while it waits, and an ended one stays as it is", async () => {
    const id = await asked("health");
    expect(await takeBackChange(PARENT_USER, { familyId: crypto.randomUUID(), requestId: id })).toMatchObject({
      error: { code: "not_found" },
    });
    expect(await takeBackChange(PARENT_USER, { familyId, requestId: id })).toEqual({ ok: true });
    officer(RLC);
    expect(await health(id, children[0]!, "Late")).toMatchObject({ error: { code: "ended" } });
    await expect(db().update(familyRequest).set({ ask: "changed" }).where(eq(familyRequest.id, id))).rejects.toThrow();
    await expect(
      db()
        .delete(familyRequest)
        .where(inArray(familyRequest.id, [id])),
    ).rejects.toThrow();
  });

  it("two answers at once: one wins", async () => {
    const id = await asked("contacts");
    officer(RLC);
    const forms = [await contacts(), await contacts()];
    const results = await Promise.all(forms.map((form) => actions.answerChangeAction(id, undefined, form)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: { code: "ended" } });
    await settled();
  });
});
