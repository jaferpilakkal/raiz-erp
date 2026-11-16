import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { enrolmentFromForm, guardiansFromForm, studentFromForm } from "@/lib/applications/to-student";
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

describe("approved form → student, guardians, enrolment (ADR-007)", () => {
  it("every form field is copied somewhere, or is listed as a workflow column", () => {
    const read = new Set(
      [
        ...Object.values(studentFromForm(form)),
        ...guardiansFromForm(form).flatMap((g) => Object.values(g)),
        ...Object.values(enrolmentFromForm(form)),
      ].map((v) => String(v).slice(1, -1)),
    );
    expect(cols.filter((c) => !read.has(c) && !NOT_COPIED.includes(c))).toEqual([]);
  });

  it("a parent the form does not name gets no guardian row", () => {
    expect(guardiansFromForm({ ...form, motherName: null }).map((g) => g.relation)).toEqual(["father"]);
  });
});
