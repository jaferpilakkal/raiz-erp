import { describe, expect, it } from "vitest";
import { addStaffInput, findStaffInput, holidaysInput, hrListsInput, leaveInput, leavingInput, salaryInput, staffFilters, staffInputs, verifyInput } from "@/lib/validators/hr"; // prettier-ignore

const ID = "11111111-1111-4111-8111-111111111111";
// H4's form as it is posted: everything is text
const khadija = {
  institutionId: ID,
  fullName: " Khadija Example ",
  dob: "1996-06-09",
  gender: "female",
  nationality: "Indian",
  mobile: "50 000 0002",
  emergencyMobile: "+971 50 000 0003",
  email: "",
  jobTitleId: ID,
  departmentId: ID,
  joinedOn: "2027-10-18",
  contractType: "",
  probationEnds: "",
  contractEnds: "",
  ministryNo: "",
  basic: "2200",
  allowance: { [ID]: "900" },
  bank: "Example Bank",
  iban: "ae07 0331 2345 6789 0123 456",
  emiratesId: "",
  expiresOn: { visa: "" },
  doc: { visa: "" },
};
const parse = (over: object) => addStaffInput.safeParse({ ...khadija, ...over });
const says = (over: object) =>
  parse(over)
    .error?.issues.map((i) => i.message)
    .join("; ");

describe("Add a staff member", () => {
  it("takes the drawing's form: what is optional may be empty", () => {
    expect(parse({}).data).toMatchObject({
      fullName: "Khadija Example",
      mobile: "+971500000002",
      emergencyMobile: "+971500000003",
      email: null,
      contractType: null,
      ministryNo: null,
      basic: 2200,
      allowance: { [ID]: 900 },
      iban: "AE070331234567890123456",
      newAllowance: null,
    });
  });
  it.each<[string, object]>([
    ["Full name is required", { fullName: " " }],
    ["Enter the person's own date of birth", { dob: "2027-06-09" }],
    ["Choose a gender", { gender: "" }],
    ["Choose a job title", { jobTitleId: "" }],
    ["Choose a department", { departmentId: "" }],
    ["Basic salary: whole dirhams, 0 if none", { basic: "2200.50" }],
    ["Each allowance: whole dirhams, 0 if none", { allowance: { [ID]: "" } }],
    ["Bank is required", { bank: "" }],
    ["The IBAN's check digits do not match: look for a mistyped digit", { iban: "AE08 0331 2345 6789 0123 456" }],
    ["The ministry person number is 14 digits", { ministryNo: "123" }],
    ["Probation cannot end before the joining date", { probationEnds: "2027-10-17" }],
    ["The contract cannot end before the joining date", { contractEnds: "2027-10-17" }],
    ["Give the new allowance a name and an amount", { newAllowance: "Phone" }],
    ["Enter the emergency contact number, like 50 000 0000, or with + and the country code", { emergencyMobile: "1234" }], // prettier-ignore
  ])("says %s", (message, over) => expect(says(over)).toBe(message));
  it("an emergency contact may live abroad; an email has one spelling", () => {
    expect(parse({ emergencyMobile: "0091 98470 00000", email: "Khadija@Example.com" }).data).toMatchObject({
      emergencyMobile: "+919847000000",
      email: "khadija@example.com",
    });
  });
});

it("a new salary names its month", () => {
  const salary = { basic: "3700", allowance: {}, seen: "x" };
  expect(salaryInput.safeParse({ ...salary, fromMonth: "2028-01" }).success).toBe(true);
  expect(salaryInput.safeParse({ ...salary, fromMonth: "2028-13" }).success).toBe(false);
});

it("the short lists take one new name each, and no list of their own making", () => {
  const form = { institutionId: ID, name: { [ID]: "Teacher, Maths" }, newName: { job_title: "Nurse", department: "" } };
  expect(hrListsInput.parse(form).newName).toEqual({ job_title: "Nurse", department: null });
  expect(hrListsInput.safeParse({ ...form, newName: { bonus: "x" } }).success).toBe(false);
});

it("a filter nobody offers is no filter", () => {
  expect(staffFilters.parse({ status: "x", department: "y" })).toEqual({ status: "active" });
  expect(staffFilters.parse({ status: "inactive", jobTitle: ID })).toEqual({ status: "inactive", jobTitle: ID });
});

const said = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? "ok" : r.error!.issues.map((i) => i.message).join(". ");

describe("leave", () => {
  const employmentId = crypto.randomUUID();
  it("half a day is one date and never a long leave", () => {
    expect(
      leaveInput.parse({ employmentId, length: "half", from: "2027-10-20", to: "2027-10-25", long: "on" }),
    ).toEqual({
      employmentId,
      half: true,
      from: "2027-10-20",
      to: "2027-10-20",
      long: false,
    });
    expect(said(leaveInput.safeParse({ employmentId, length: "days", from: "2027-10-20", to: "2027-10-19" }))).toMatch("cannot be before"); // prettier-ignore
    expect(said(leaveInput.safeParse({ employmentId, length: "days", from: "2027-10-20", to: "2029-10-19" }))).toMatch("at most a year"); // prettier-ignore
  });
  it("each way of paying asks for its own proof, and drops what belongs to another", () => {
    expect(said(verifyInput.safeParse({ decision: "paid_medical" }))).toMatch("medical certificate");
    expect(said(verifyInput.safeParse({ decision: "paid_special", reason: " " }))).toMatch("special reason");
    expect(said(verifyInput.safeParse({ decision: "unpaid" }))).toMatch("taken off");
    expect(said(verifyInput.safeParse({}))).toMatch("Choose how the leave is paid");
    expect(verifyInput.parse({ decision: "unpaid", unpaidFrom: "basic", reason: "Funeral" })).toMatchObject({ reason: null, unpaidFrom: "basic" }); // prettier-ignore
    expect(verifyInput.parse({ decision: "none", unpaidFrom: "basic" })).toMatchObject({ decision: null, unpaidFrom: null }); // prettier-ignore
  });
  it("a holiday has a name and its days in order", () => {
    const base = { institutionId: employmentId, year: ID };
    expect(holidaysInput.parse({ ...base, newFrom: "2028-01-01", newName: "New Year" }).added).toEqual({ from: "2028-01-01", to: "2028-01-01", name: "New Year" }); // prettier-ignore
    expect(said(holidaysInput.safeParse({ ...base, newFrom: "2028-01-01" }))).toMatch("a name and its first day");
    expect(said(holidaysInput.safeParse({ ...base, newFrom: "2028-01-02", newTo: "2028-01-01", newName: "New Year" }))).toMatch("cannot be before"); // prettier-ignore
  });
});

describe("finding, moving and an earlier employment", () => {
  it("the find box takes a whole Emirates ID number or a name", () => {
    const found = (q: string) => findStaffInput.safeParse({ q });
    expect(found(" Khadija ").data).toEqual({ name: "Khadija" });
    expect(found("Khadija 2").data).toEqual({ name: "Khadija 2" });
    expect(found("خديجة").data).toEqual({ name: "خديجة" });
    expect(found("784 1996 0000000 1").data).toEqual({ emiratesId: "784-1996-0000000-1" });
    expect(said(found("784-1996"))).toMatch("the whole Emirates ID number");
    expect(found("K").success).toBe(false);
  });
  it("only a move names an institution and may keep the roles", () => {
    const left = { lastDay: "2027-10-15", to: ID, keepsRoles: "on" };
    expect(leavingInput.parse({ ...left, reason: "moved" })).toMatchObject({ to: ID, keepsRoles: true });
    expect(leavingInput.parse({ ...left, reason: "resigned" })).toMatchObject({ to: null, keepsRoles: false });
  });
  it("an earlier employment is an institution and two days before this one, or nothing", () => {
    const job = { jobTitleId: ID, departmentId: ID, joinedOn: "2025-01-15", seen: "" };
    const before = { earlierInstitution: ID, earlierFrom: "2023-09-01", earlierTo: "2025-01-14" };
    const saved = (over: object) => staffInputs.job.safeParse({ ...job, ...over });
    expect([saved({}).success, saved(before).success]).toEqual([true, true]);
    expect(said(saved({ ...before, earlierInstitution: "" }))).toMatch("Choose the institution");
    expect(said(saved({ ...before, earlierTo: "" }))).toMatch("last day of the earlier");
    expect(said(saved({ ...before, earlierTo: "2023-08-31" }))).toMatch("cannot end before");
    expect(said(saved({ ...before, earlierTo: "2025-01-15" }))).toMatch("before this joining date");
  });
});
