import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  enrolmentFromForm,
  familyFromForm,
  guardiansFromForm,
  keepWhereBlank,
  recordFromAnswer,
  studentFromForm,
} from "@/lib/applications/to-student";
import { application } from "@/lib/db/schema";

type Form = typeof application.$inferSelect;
const cols = Object.keys(getTableColumns(application)) as (keyof Form)[];
// a form whose every value names its own column, so the mapping's outputs say which columns they read
const form = Object.fromEntries(cols.map((c) => [c, `<${c}>`])) as unknown as Form;

/** Workflow columns: the officer's and the system's, not the parent's answers, so nothing copies them. */
const NOT_COPIED = [
  "reference",
  "status",
  "source",
  "submittedAt",
  "submittedByUserId",
  "studentId", // the child a re-registration is for (stage 5): there already
  "claimedAdmissionNo", // confirmed as admissionNo, which becomes the student's number
  "siblingClaimed",
  "siblingClaimText",
  "admissionNo",
  "siblingVerdict",
  "siblingStudentId",
  "siblingVerifiedBy",
  "siblingVerifiedAt",
  "feePlanId",
  "needsInfoNote",
  "rejectionReason",
  "reviewedBy",
  "decidedAt",
  "version",
];

describe("an approved answer writes only what the parent changed (stage 5, Y6)", () => {
  const sent = { ...form, photoPath: null, emiratesIdDocPath: null, sponsorEmiratesIdDocPath: null, passportDocPath: null, otherDocPath: null } as typeof form; // prettier-ignore
  it("nothing changed: nothing is written, whatever the form copied", () => {
    expect(recordFromAnswer(sent, [])).toEqual({ student: {}, contacts: null });
    expect(recordFromAnswer(sent, ["home", "transport"])).toEqual({ student: {}, contacts: null });
  });
  it("a changed section is written as it is, emptied answers too, and a new file always", () => {
    const { student, contacts } = recordFromAnswer(
      {
        ...sent,
        medicalInfo: "NIL",
        healthAllergies: null,
        photoPath: "applications/x/new.jpg",
        email: " New@Example.com",
      },
      ["health", "contacts", "email"],
    );
    expect(student).toMatchObject({
      healthConditions: null,
      healthAllergies: null,
      photoPath: "applications/x/new.jpg",
    });
    expect(student).not.toHaveProperty("emiratesId");
    // a number alone never writes the login email, nor a parent the form does not name
    const { contacts: numbers } = recordFromAnswer({ ...sent, motherName: null }, ["contacts"]);
    expect(numbers!.loginEmail).toBeUndefined();
    expect(numbers).not.toHaveProperty("mother");
    expect(contacts).toMatchObject({ loginEmail: "new@example.com", father: { mobile: form.fatherMobile } });
  });
});

describe("approved form → student, family, guardians, enrolment (ADR-007)", () => {
  it("every form field is copied somewhere, or is listed as a workflow column", () => {
    const read = new Set(
      [
        ...Object.values(studentFromForm(form)),
        ...Object.values(familyFromForm(form)),
        ...guardiansFromForm(form).flatMap((g) => Object.values(g)),
        ...Object.values(enrolmentFromForm(form)),
      ].map((v) => String(v).slice(1, -1)),
    );
    expect(cols.filter((c) => !read.has(c) && !NOT_COPIED.includes(c))).toEqual([]);
  });

  it("a parent the form does not name gets no guardian row", () => {
    expect(guardiansFromForm({ ...form, motherName: null }).map((g) => g.relation)).toEqual(["father"]);
  });

  it("a re-registration keeps a stored value its form leaves blank; the Emirates ID and its expiry go together", () => {
    const stored = { mobile: "+971500000001", emiratesId: "784-2015-1234567-1", emiratesIdValidTo: "2030-01-31" };
    expect(keepWhereBlank({ mobile: null, emiratesId: null, emiratesIdValidTo: null }, stored)).toEqual(stored);
    // a new expiry without a new ID would sit beside last year's ID: the stored pair is kept whole
    expect(
      keepWhereBlank({ mobile: "+971500000002", emiratesId: null, emiratesIdValidTo: "2031-05-01" }, stored),
    ).toEqual({ ...stored, mobile: "+971500000002" });
    expect(
      keepWhereBlank({ mobile: null, emiratesId: "784-2015-7654321-2", emiratesIdValidTo: "2031-05-01" }, stored),
    ).toEqual({ ...stored, emiratesId: "784-2015-7654321-2", emiratesIdValidTo: "2031-05-01" });
  });
});
