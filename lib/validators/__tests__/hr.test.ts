import { describe, expect, it } from "vitest";
import { addStaffInput, hrListsInput, salaryInput, staffFilters } from "@/lib/validators/hr";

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
