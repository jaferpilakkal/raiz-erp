import { beforeEach, describe, expect, it, vi } from "vitest";

// Completing a step schedules that step's mail, and a refused step schedules nothing (ADR-029; Codex, PR #177).
// The real server actions with their real input schemas; the session, the scope reads and the workflows are stubs,
// so what is under test is each action's own wiring: remove an `emailAfter` call and its case here fails.
const m = vi.hoisted(() => ({
  emailAfter: vi.fn(),
  /** authorize's answer */
  allow: true,
  /** the children whose class the parents are not told of yet */
  later: [] as string[],
  /** what the step's workflow answers */
  result: { ok: true } as unknown,
}));
const INST = "22222222-2222-4222-8222-222222222222";
const USER = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", fullName: "Fictional Officer" };
const BY = { id: USER.id };
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [FORM, FORM2, E1, E2, DIV, DOC, DOC2, REQUEST, PAYMENT] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

const workflow = async () => m.result;
vi.mock("@/lib/email/after", () => ({ emailAfter: m.emailAfter }));
vi.mock("@/lib/email/mailer", () => ({ emailOn: () => true }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => USER }));
vi.mock("@/lib/auth/client-ip", () => ({ clientIp: async () => "127.0.0.1" }));
vi.mock("@/lib/authz", () => ({ authorize: () => ({ ok: m.allow }), may: () => m.allow }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/db/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/db/review", () => ({
  institutionOf: async () => INST,
  institutionsOf: async (ids: string[]) => new Map(ids.map((i) => [i, INST])),
}));
vi.mock("@/lib/db/students", () => ({ enrolmentScope: async () => ({ institutionId: INST }) }));
vi.mock("@/lib/db/collection", () => ({ paymentEnrolmentId: async () => E1 }));
vi.mock("@/lib/db/refund-requests", () => ({
  refundRequestScope: async () => ({ institutionId: INST, enrolmentId: E1 }),
}));
vi.mock("@/lib/db/applications", () => ({ today: () => "2027-11-15" }));
vi.mock("@/lib/db/years", () => ({
  openingYears: async () => [{ id: id(0) }],
  pickYears: async () => ({ yearIds: [id(0)] }),
}));
vi.mock("@/lib/db/divisions", () => ({
  divisionInstitution: async () => INST,
  toldOfClass: async (ids: string[]) => ids.filter((i) => !m.later.includes(i)),
}));
vi.mock("@/lib/documents/read", () => ({ readDocument: async () => null }));
vi.mock("@/lib/workflows/applications", () => ({ submitApplication: workflow }));
vi.mock("@/lib/workflows/review", () => ({ requestInfo: workflow, rejectApplication: workflow }));
vi.mock("@/lib/workflows/approve", () => ({ approveApplication: workflow, approveMany: workflow }));
vi.mock("@/lib/workflows/correct", () => ({}));
vi.mock("@/lib/workflows/fees", () => ({}));
vi.mock("@/lib/workflows/form", () => ({ pgError: () => ({}) }));
vi.mock("@/lib/workflows/divisions", () => ({ allocateDivision: workflow }));
vi.mock("@/lib/workflows/students", () => ({ changeStatus: workflow }));
vi.mock("@/lib/workflows/reregistration", () => ({}));
vi.mock("@/lib/workflows/year-end", () => ({ decideLeaving: workflow }));
vi.mock("@/lib/workflows/collection/collect", () => ({ collectPayment: workflow }));
vi.mock("@/lib/workflows/collection/fees", () => ({}));
vi.mock("@/lib/workflows/collection/money", () => ({
  refundOverpaid: workflow,
  requestRefund: workflow,
  approveRefundRequest: workflow,
  cancelReceipt: workflow,
}));
vi.mock("@/lib/db/teachers/classes", () => ({
  classAccess: async () => (m.allow ? { divisionId: DIV, institutionId: INST, as: "teacher" } : null),
}));
vi.mock("@/lib/db/teachers/requests", () => ({ requestFile: async () => ({ path: null, divisionId: DIV }) }));
vi.mock("@/lib/db/teachers/student", () => ({}));
vi.mock("@/lib/workflows/teachers/absences", () => ({ recordAbsence: workflow }));
vi.mock("@/lib/workflows/teachers/requests", () => ({ answerRequest: workflow }));
vi.mock("@/lib/workflows/email", () => ({ feeReminders: workflow, sendEmail: workflow }));

const absences = await import("@/lib/actions/absences");
const requests = await import("@/lib/actions/leave-requests");
const forms = await import("@/lib/actions/applications");
const review = await import("@/lib/actions/review");
const divisions = await import("@/lib/actions/divisions");
const money = await import("@/lib/actions/collection");
const email = await import("@/lib/actions/email");
const students = await import("@/lib/actions/students");
const reregistration = await import("@/lib/actions/reregistration");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
/** A saved step that sends the browser on: the action throws Next's redirect. */
const redirected = (run: Promise<unknown>) => expect(run).rejects.toThrow(/^redirect:/);
const refused = { ok: false, code: "refused", error: { code: "refused", message: "Refused." } };
const scheduled = () => m.emailAfter.mock.calls;

beforeEach(() => {
  m.emailAfter.mockClear();
  m.allow = true;
  m.later = [];
  m.result = { ok: true };
});

describe("the parent's form", () => {
  const form = () =>
    fd({
      institutionId: INST,
      programId: id(1),
      gradeId: id(2),
      admissionType: "new",
      siblingClaimed: "no",
      studentName: "Fictional Child",
      dob: "2019-03-04",
      gender: "boy",
      nationalityState: "Indian, Kerala",
      email: "parent@example.com",
      mobile: "+971 50 000 0000",
      fatherName: "Fictional Father",
      areaId: id(3),
      villaDetails: "Villa 1",
      transportOptIn: "no",
    });
  const state = { nonce: 0, message: "", fields: {}, values: {} };

  it("a received form is acknowledged: from the parent with no sender, from a manual entry with who entered it", async () => {
    m.result = { ok: true, id: FORM, reference: "RLC-1" };
    await redirected(forms.submitPublicApplicationAction(state, form()));
    expect(scheduled()).toEqual([[{ kind: "form_received", applicationId: FORM }, null]]);
    m.emailAfter.mockClear();
    await redirected(forms.submitManualApplicationAction(state, form()));
    expect(scheduled()).toEqual([[{ kind: "form_received", applicationId: FORM }, BY]]);
  });

  it("nothing for a form that was not saved: invalid, refused by the workflow, or a manual entry out of scope", async () => {
    m.result = { ok: true, id: FORM, reference: "RLC-1" };
    expect((await forms.submitPublicApplicationAction(state, fd({})))?.message).not.toBe("");
    m.allow = false;
    expect((await forms.submitManualApplicationAction(state, form()))?.message).toMatch(/cannot enter forms/);
    m.allow = true;
    m.result = { ok: false, error: { message: "Already sent." } };
    expect((await forms.submitPublicApplicationAction(state, form()))?.message).toMatch(/Already sent/);
    expect(scheduled()).toEqual([]);
  });
});

describe("review", () => {
  const cases = [
    {
      name: "Request info sends the officer's note",
      run: () => review.requestInfoAction(FORM, undefined, fd({ note: "Passport copy" })),
      bad: () => review.requestInfoAction(FORM, undefined, fd({ note: "" })),
      job: { kind: "needs_info", applicationId: FORM, note: "Passport copy" },
    },
    {
      name: "Reject says so, and carries no reason",
      run: () => review.rejectAction(FORM, undefined, fd({ reason: "No seats" })),
      bad: () => review.rejectAction(FORM, undefined, fd({ reason: "" })),
      job: { kind: "rejected", applicationId: FORM },
    },
    {
      name: "Approve sends the letter",
      run: () => review.approveAction(FORM, undefined, fd({ version: "1", fees: "[]" })),
      bad: () => review.approveAction(FORM, undefined, fd({ version: "1" })),
      job: { kind: "approved", applicationId: FORM },
    },
  ];
  for (const c of cases)
    it(`${c.name}; nothing when the step is refused`, async () => {
      expect(await c.run()).toEqual({ ok: true });
      expect(scheduled()).toEqual([[c.job, BY]]);
      m.emailAfter.mockClear();

      m.result = refused;
      expect(await c.run()).toEqual(refused);
      m.result = { ok: true };
      m.allow = false;
      expect((await c.run()).ok).toBe(false);
      m.allow = true;
      expect((await c.bad()).ok).toBe(false);
      expect((await review.requestInfoAction("not-an-id", undefined, fd({ note: "x" }))).ok).toBe(false);
      expect(scheduled()).toEqual([]);
    });

  it("Bulk approve sends a letter for each form approved, none for a form refused or out of scope", async () => {
    const ticked = fd({ [`approve.${FORM}`]: "on", [`approve.${FORM2}`]: "on" });
    m.result = { approved: 1, refused: [{ name: "Fictional Child", message: "Refused." }], letters: [FORM] };
    expect((await review.bulkApproveAction(undefined, ticked)).ok).toBe(true);
    expect(scheduled()).toEqual([[[{ kind: "approved", applicationId: FORM }], USER]]);
    m.emailAfter.mockClear();

    m.result = { approved: 0, refused: [{ name: "Fictional Child", message: "Refused." }], letters: [] };
    await review.bulkApproveAction(undefined, ticked);
    expect((await review.bulkApproveAction(undefined, fd({}))).ok).toBe(false);
    expect(scheduled()).toEqual([]);
  });
});

describe("divisions", () => {
  const ticked = () => fd({ divisionId: DIV, [`enrolment.${E1}`]: "on", [`enrolment.${E2}`]: "on" });

  it("Allocate tells each allocated student's parents; nothing when it is refused", async () => {
    m.result = { ok: true, message: "Allocated 2." };
    expect((await divisions.allocateAction(undefined, ticked())).ok).toBe(true);
    expect(scheduled()).toEqual([
      [
        [
          { kind: "allocated", enrolmentId: E1 },
          { kind: "allocated", enrolmentId: E2 },
        ],
        BY,
      ],
    ]);
    m.emailAfter.mockClear();
    await redirected(divisions.allocateOneAction(undefined, fd({ divisionId: DIV, [`enrolment.${E1}`]: "on" })));
    expect(scheduled()).toEqual([[[{ kind: "allocated", enrolmentId: E1 }], BY]]);
    m.emailAfter.mockClear();
    // next year's class of a child at Raiz this year is named to nobody yet (stage 5, Y7)
    m.later = [E1];
    await divisions.allocateAction(undefined, ticked());
    expect(scheduled()).toEqual([[[{ kind: "allocated", enrolmentId: E2 }], BY]]);
    m.later = [];
    m.emailAfter.mockClear();

    m.result = refused;
    expect((await divisions.allocateAction(undefined, ticked())).ok).toBe(false);
    expect((await divisions.allocateOneAction(undefined, ticked())).ok).toBe(false);
    m.result = { ok: true, message: "Allocated 2." };
    m.allow = false;
    expect((await divisions.allocateAction(undefined, ticked())).ok).toBe(false);
    m.allow = true;
    expect((await divisions.allocateAction(undefined, fd({ divisionId: DIV }))).ok).toBe(false);
    expect(scheduled()).toEqual([]);
  });
});

describe("a child who leaves (stage 5, Y10)", () => {
  const leave = fd({ id: E1, version: "1", status: "withdrawn", effectiveDate: "2027-11-15", reason: "Moving away" });
  const cases = [
    { name: "Update status", run: () => students.changeStatusAction(undefined, leave) },
    {
      name: "Not coming back, on Year end",
      run: () => reregistration.decideLeavingAction(E1, undefined, fd({ reason: "Moving away" })),
    },
  ];
  for (const c of cases)
    it(`${c.name} mails the certificate made, at once; nothing when none was made or the step is refused`, async () => {
      m.result = { ok: true, certificate: E2 };
      expect(await c.run()).toMatchObject({ ok: true });
      expect(scheduled()).toEqual([[{ kind: "leaving_certificate", enrolmentId: E2 }, BY]]);
      m.emailAfter.mockClear();

      m.result = { ok: true };
      expect((await c.run()).ok).toBe(true);
      m.result = refused;
      expect((await c.run()).ok).toBe(false);
      m.result = { ok: true, certificate: E2 };
      m.allow = false;
      expect((await c.run()).ok).toBe(false);
      expect(scheduled()).toEqual([]);
    });
});

describe("fee collection", () => {
  const paid = { mode: "pos", reference: "POS-1" };
  const cases: { name: string; run: () => Promise<unknown>; bad: () => Promise<unknown>; ok: unknown; job: unknown }[] =
    [
      {
        name: "Save payment sends the receipt",
        run: () =>
          money.collectAction(undefined, fd({ enrolmentId: E1, amount: "100", receivedOn: "2027-11-15", ...paid })),
        bad: () => money.collectAction(undefined, fd({ enrolmentId: E1, amount: "1.5", ...paid })),
        ok: { ok: true, paymentId: PAYMENT, documentId: DOC, receiptNo: "R-1", split: [100, 0, 0] },
        job: { kind: "receipt", documentIds: [DOC] },
      },
      {
        name: "Record refund sends the refund letter and its credit note",
        run: () =>
          money.refundAction({
            enrolmentId: E1,
            term: 1,
            amount: 100,
            refundedOn: "2027-11-15",
            reason: "Paid twice",
            ...paid,
          }),
        bad: () => money.refundAction({ enrolmentId: E1, term: 1, amount: 100, refundedOn: "2027-11-16", ...paid }),
        ok: { ok: true, letterId: DOC, creditNoteId: DOC2, creditNoteNo: "CN-1" },
        job: { kind: "refund", documentIds: [DOC, DOC2] },
      },
      {
        name: "Request refund tells whoever may approve it",
        run: () => money.requestRefundAction({ enrolmentId: E1, term: 1, amount: 100, reason: "Paid twice" }),
        bad: () => money.requestRefundAction({ enrolmentId: E1, term: 1, amount: 100, reason: "" }),
        ok: { ok: true, requestId: REQUEST },
        job: { kind: "refund_requested", requestId: REQUEST },
      },
      {
        name: "An approved refund request sends the refund letter and its credit note",
        run: () => money.approveRefundRequestAction({ requestId: REQUEST, refundedOn: "2027-11-15", ...paid }),
        bad: () => money.approveRefundRequestAction({ requestId: REQUEST, refundedOn: "2027-11-16", ...paid }),
        ok: { ok: true, letterId: DOC, creditNoteId: DOC2, creditNoteNo: "CN-1" },
        job: { kind: "refund", documentIds: [DOC, DOC2] },
      },
      {
        name: "Cancel receipt sends the credit note",
        run: () => money.cancelReceiptAction({ paymentId: PAYMENT, reason: "Typed twice" }),
        bad: () => money.cancelReceiptAction({ paymentId: PAYMENT, reason: "" }),
        ok: { ok: true, creditNoteId: DOC2 },
        job: { kind: "cancelled", documentIds: [DOC2] },
      },
    ];
  for (const c of cases)
    it(`${c.name}; nothing when the step is refused`, async () => {
      m.result = c.ok;
      // a saved payment redirects to its receipt; the others answer
      await c.run().catch((e: unknown) => expect(String(e)).toMatch(/redirect:/));
      expect(scheduled()).toEqual([[c.job, USER]]);
      m.emailAfter.mockClear();

      m.result = { ok: false, code: "out_of_scope" };
      expect(await c.run()).toMatchObject({ ok: false });
      m.result = c.ok;
      m.allow = false;
      expect(await c.run()).toMatchObject({ ok: false, error: { code: "out_of_scope" } });
      m.allow = true;
      expect(await c.bad()).toMatchObject({ ok: false, error: { code: "invalid" } });
      expect(scheduled()).toEqual([]);
    });

  it("a cancelled carried-over payment has no credit note, so nothing is sent", async () => {
    m.result = { ok: true, creditNoteId: null };
    expect(await money.cancelReceiptAction({ paymentId: PAYMENT, reason: "Typed twice" })).toEqual({ ok: true });
    expect(scheduled()).toEqual([]);
  });

  it("Send fee reminder schedules the ticked students who have an address; nothing when none has, or out of scope", async () => {
    const ticked = fd({ [`remind.${E1}`]: "on", [`remind.${E2}`]: "on", year: id(0), payment: "pending" });
    const job = { kind: "fee_reminder", enrolmentId: E1, amount: 500, lines: ["Term 1: AED 500"] };
    m.result = [
      { institutionId: INST, job },
      { institutionId: INST, job: null },
    ];
    expect(await email.sendRemindersAction(undefined, ticked)).toEqual({
      ok: true,
      message: "Sending a reminder for 1 student. No email on file for 1 student.",
    });
    expect(scheduled()).toEqual([[[job], USER]]);
    m.emailAfter.mockClear();

    m.result = [{ institutionId: INST, job: null }];
    expect((await email.sendRemindersAction(undefined, ticked)).ok).toBe(false);
    m.result = [{ institutionId: INST, job }];
    m.allow = false;
    expect((await email.sendRemindersAction(undefined, ticked)).ok).toBe(false);
    m.allow = true;
    expect((await email.sendRemindersAction(undefined, fd({ year: id(0) }))).ok).toBe(false);
    expect(scheduled()).toEqual([]);
  });
});

describe("the class (stage 2, tasks 6.5 and 6.6)", () => {
  const away = () => fd({ day: "2027-11-15", enrolmentIds: E1, length: "full", reason: "" });

  it("Record absence tells the parents the workflow names; nothing when it is refused", async () => {
    const mail = [{ kind: "absence", enrolmentId: E1, day: "2027-11-15", half: false }];
    m.result = { ok: true, mail };
    expect((await absences.recordAbsenceAction(DIV, undefined, away())).ok).toBe(true);
    expect(scheduled()).toEqual([[mail, BY]]);
    m.emailAfter.mockClear();
    m.result = { ok: false, error: { code: "recorded", message: "Refused." } };
    expect((await absences.recordAbsenceAction(DIV, undefined, away())).ok).toBe(false);
    m.allow = false;
    expect((await absences.recordAbsenceAction(DIV, undefined, away())).ok).toBe(false);
    expect(scheduled()).toEqual([]);
  });

  it("Approve and Reject tell the parents; nothing when refused or without a reason", async () => {
    m.result = { ok: true };
    for (const answer of ["approve", "reject"] as const)
      expect((await requests.answerRequestAction(REQUEST, answer, undefined, fd({ reason: "A test." }))).ok).toBe(true);
    expect(scheduled()).toEqual(Array(2).fill([{ kind: "leave_answered", requestId: REQUEST }, USER]));
    m.emailAfter.mockClear();
    expect((await requests.answerRequestAction(REQUEST, "reject", undefined, fd({ reason: " " }))).ok).toBe(false);
    m.result = { ok: false, error: { code: "ended", message: "Refused." } };
    expect((await requests.answerRequestAction(REQUEST, "approve", undefined, fd({}))).ok).toBe(false);
    expect(scheduled()).toEqual([]);
  });
});
