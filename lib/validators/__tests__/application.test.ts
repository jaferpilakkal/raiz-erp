import { describe, expect, it } from "vitest";
import { formatPhone } from "@/lib/format";
import { applicationInput, phoneDigits } from "../application";

const id = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

// Fictional family (wireframe v1.0 example student).
const valid = {
  institutionId: id(1),
  programId: id(2),
  gradeId: id(3),
  admissionType: "re_registration",
  claimedAdmissionNo: "RZ-2024-118",
  siblingClaimed: "no",
  studentName: "  Aisha Rahman ",
  dob: "2014-05-14",
  gender: "girl",
  nationalityState: "Indian, Kerala",
  email: "parent@example.com",
  mobile: "+971 50 000 0000",
  fatherName: "Omar Rahman",
  areaId: id(4),
  villaDetails: "Villa 14, Street 9, Baniyas West",
  transportOptIn: "no",
};

const parse = (over: Record<string, unknown> = {}) => applicationInput.safeParse({ ...valid, ...over });
const message = (over: Record<string, unknown>) => {
  const r = parse(over);
  return r.success ? null : r.error.issues[0].message;
};

describe("applicationInput", () => {
  it("accepts the minimal valid form and normalises it", () => {
    const r = parse();
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.studentName).toBe("Aisha Rahman");
    expect(r.data.mobile).toBe("+971500000000");
    expect(r.data.whatsapp).toBeNull();
    expect(r.data.previousSchool).toBe("NIL");
    expect(r.data.medicalInfo).toBe("NIL");
    expect(r.data.emiratesId).toBeNull();
    expect(r.data.siblingClaimed).toBe(false);
    expect(r.data.transportOptIn).toBe(false);
  });

  it("whatsapp 'same as mobile' copies the normalised mobile", () => {
    const r = parse({ whatsappSame: "on" });
    expect(r.success && r.data.whatsapp).toBe("+971500000000");
  });

  it("takes a UAE mobile without its code (the form's picker shows +971) and stores it with the code", () => {
    for (const typed of ["50 000 0000", "050-000-0000", "(050) 000 0000", "+971 50 000 0000", "00971500000000"]) {
      const r = parse({ mobile: typed });
      expect(r.success && r.data.mobile).toBe("+971500000000");
    }
  });

  it("shows the review page the mobile as it will be stored", () => {
    for (const typed of ["500000071", "050-000-0071", "+971 50 000 0071"]) {
      expect(formatPhone(`+971${phoneDigits(typed)}`)).toBe("+971 50 000 0071");
    }
  });

  it("refuses a number that is not a UAE mobile", () => {
    expect(message({ mobile: "50 000 000" })).toMatch(/UAE mobile/); // 8 digits
    expect(message({ mobile: "2 123 4567" })).toMatch(/UAE mobile/); // a landline
    expect(message({ mobile: "+44 7700 900000" })).toMatch(/UAE mobile/); // another country
    expect(message({ mobile: "569,678,607,055,511,000" })).toMatch(/UAE mobile/);
    expect(message({ fatherMobile: "12345" })).toMatch(/UAE mobile/);
  });

  it("checks the Emirates ID format and requires its expiry date", () => {
    expect(parse({ emiratesId: "784-2014-1234567-1", emiratesIdValidTo: "2028-01-31" }).success).toBe(true);
    expect(message({ emiratesId: "784-2014-123456-1", emiratesIdValidTo: "2028-01-31" })).toMatch(/15-digit/);
    expect(message({ emiratesId: "123201412345671", emiratesIdValidTo: "2028-01-31" })).toMatch(/784/);
    expect(message({ emiratesId: "784x201412345671", emiratesIdValidTo: "2028-01-31" })).toMatch(/15-digit/);
    expect(message({ emiratesId: "784-2014-1234567-1" })).toMatch(/valid to/i);
  });

  it("takes the Emirates ID typed on a number pad (no dashes) or with spaces, and stores it dashed", () => {
    for (const typed of ["784201412345671", "784 2014 1234567 1"]) {
      const r = parse({ emiratesId: typed, emiratesIdValidTo: "2028-01-31" });
      expect(r.success && r.data.emiratesId).toBe("784-2014-1234567-1");
    }
  });

  it("ignores a typed WhatsApp number when 'same as mobile' is ticked", () => {
    const r = parse({ whatsappSame: "on", whatsapp: "abc" });
    expect(r.success && r.data.whatsapp).toBe("+971500000000");
  });

  it("'same as mobile' for the father and mother stores their mobile and ignores the box (owner, 7 Dec 2026)", () => {
    const r = parse({
      fatherMobile: "50 111 2222",
      fatherWhatsappSame: "on",
      fatherWhatsapp: "not a number",
      motherMobile: "50 333 4444",
      motherWhatsapp: "52 555 6666",
    });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.fatherWhatsapp).toBe("+971501112222");
    expect(r.data.motherWhatsapp).toBe("+971525556666"); // unticked: its own number
    expect(r.data).not.toHaveProperty("fatherWhatsappSame");
    const blank = parse({ motherWhatsappSame: "on" }); // ticked with no mobile: nothing stored
    expect(blank.success && blank.data.motherWhatsapp).toBeNull();
  });

  it("requires the elder sibling's details when the sibling box is Yes", () => {
    expect(message({ siblingClaimed: "yes" })).toMatch(/sibling/i);
    const r = parse({ siblingClaimed: "yes", siblingClaimText: "Omar Rahman · GRADE-9 · Raiz Learning Centre" });
    expect(r.success && r.data.siblingClaimed).toBe(true);
  });

  it("keeps the existing admission number only for re-registrations", () => {
    const r = parse({ admissionType: "new" });
    expect(r.success && r.data.claimedAdmissionNo).toBeNull();
  });

  it("drops the pickup point unless transport is wanted; it defaults to the villa", () => {
    const no = parse({ pickupPoint: "Gate 2" });
    expect(no.success && no.data.pickupPoint).toBeNull();
    const yes = parse({ transportOptIn: "yes" });
    expect(yes.success && yes.data.pickupPoint).toBe("Villa 14, Street 9, Baniyas West");
    const gate = parse({ transportOptIn: "yes", pickupPoint: "Gate 2" });
    expect(gate.success && gate.data.pickupPoint).toBe("Gate 2");
  });

  it("needs a father or a mother", () => {
    expect(message({ fatherName: "" })).toMatch(/father or mother/i);
    expect(parse({ fatherName: "", motherName: "Maryam Rahman" }).success).toBe(true);
  });

  it("refuses future or implausible birth dates and impossible calendar dates", () => {
    expect(message({ dob: "2999-01-01" })).toMatch(/birth/i);
    expect(message({ dob: "1950-01-01" })).toMatch(/birth/i);
    expect(message({ dob: "2014-02-31" })).toBeTruthy();
  });

  it("refuses missing required fields and unknown enum values", () => {
    expect(parse({ studentName: " " }).success).toBe(false);
    expect(parse({ gender: "x" }).success).toBe(false);
    expect(parse({ admissionType: "walk_in" }).success).toBe(false);
    expect(parse({ gradeId: "not-a-uuid" }).success).toBe(false);
  });

  it("caps text lengths", () => {
    expect(parse({ medicalInfo: "x".repeat(2001) }).success).toBe(false);
    expect(parse({ studentName: "x".repeat(121) }).success).toBe(false);
  });
});
