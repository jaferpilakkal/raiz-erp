import { describe, expect, it } from "vitest";
import { computeFeePlan } from "@/lib/fees";
import { aisha, daniel } from "../../../tests/factories";
import { buildLetterSnapshot, contentHash, LETTER_TEMPLATE, layoutRows, splitFees, type LetterFacts } from "../letter";
import sharp from "sharp";
import { renderLetterPdf, type LetterImages } from "../pdf/letter";

// Wireframe screen 7 (fictional): Aisha, GRADE-7 re-registration at Raiz Learning Centre.
const facts = (over: Partial<LetterFacts> = {}): LetterFacts => ({
  yearLabel: "2027-2028",
  institution: {
    name: "Raiz Learning Centre",
    address: "Example Avenue, Abu Dhabi",
    phone: "+97125550102",
    logoPath: null,
    letterheadPath: "institutions/x/letterhead-abc.png",
  },
  admissionDate: "2026-11-11",
  programName: "Raiz Junior Scholar",
  admissionNo: "RZ-2024-118",
  gradeName: "GRADE-7",
  admissionType: "re_registration",
  student: {
    fullName: "Aisha Rahman",
    dob: "2014-05-14",
    gender: "girl",
    nationalityState: "Indian, Kerala",
    email: "Khalid.R@example.com",
    emiratesId: "784-2014-0000000-0",
    emiratesIdValidTo: "2029-08-20",
    mobile: "+971 50 000 0001",
    whatsapp: "+971 50 000 0001",
    photoPath: "applications/a/photo.jpg",
    previousSchool: "Raiz Learning Centre",
    completedClass: "GRADE-6",
    schoolCountry: "UAE",
    curriculum: "CBSE",
    healthConditions: "Nil",
    healthAllergies: null,
    healthMedication: null,
    healthNotes: null,
    villaDetails: "Villa 14, Street 9, Baniyas West",
  },
  guardians: [
    {
      relation: "father",
      fullName: "Khalid Rahman",
      profession: "Engineer",
      email: "khalid.r@example.com",
      mobile: "+971 50 000 0001",
      whatsapp: "+971 50 000 0001",
    },
    {
      relation: "mother",
      fullName: "Noor Rahman",
      profession: "Teacher",
      email: "noor.r@example.com",
      mobile: "+971 55 000 0002",
      whatsapp: "+971 55 000 0002",
    },
  ],
  transport: { optIn: true, areaName: "Baniyas", pickupPoint: null },
  fees: computeFeePlan(aisha),
  ...over,
});

const value = (s: ReturnType<typeof buildLetterSnapshot>, label: string, nth = 0) =>
  s.sections.flatMap((x) => x.rows).filter((r) => r.label === label)[nth]?.value;

describe("buildLetterSnapshot (wireframe screen 7, requirements §4.7)", () => {
  const s = buildLetterSnapshot(facts());

  it("prints the year, institution header, photo and the template's sections in order", () => {
    expect(s.title).toBe("ADMISSION FORM 2027-2028");
    // the letterhead replaces logo, name and address on the page, so they are not part of what it prints
    expect(s.institution).toEqual({
      name: "Raiz Learning Centre",
      address: "",
      letterhead: "institutions/x/letterhead-abc.png",
      logo: null,
    });
    const plainHead = { ...facts().institution, letterheadPath: null, logoPath: "institutions/x/logo-abc.png" };
    expect(buildLetterSnapshot(facts({ institution: plainHead })).institution).toEqual({
      name: "Raiz Learning Centre",
      address: "Example Avenue, Abu Dhabi",
      phone: "+971 2 555 0102",
      letterhead: null,
      logo: "institutions/x/logo-abc.png",
    });
    // no number in Masters: no key, so letters made before there was one keep their hash
    const bare = buildLetterSnapshot(facts({ institution: { ...plainHead, phone: null } }));
    expect(bare.institution).not.toHaveProperty("phone");
    expect(s.photo).toBe("applications/a/photo.jpg");
    expect(s.sections.map((x) => x.title)).toEqual([
      "Admission details",
      "Student details",
      "Parent details",
      "Previous academic information",
      "Conveyance information",
    ]);
  });

  it("Health prints under Medical information: Conditions alone as before, the others labelled", () => {
    // the hash these facts had when the student held one "Medical information"
    expect(contentHash(s)).toBe("fcb662080684e6e753f57669fc87225c470ce80638469293538518dd9a45751d");
    const printed = (over: Partial<LetterFacts["student"]>) =>
      value(buildLetterSnapshot(facts({ student: { ...facts().student, ...over } })), "Medical information");
    const rest = { healthAllergies: "Peanuts", healthMedication: "Inhaler", healthNotes: "Call her mother first" };
    expect(printed({ healthConditions: "Asthma", ...rest })).toBe(
      "ASTHMA; ALLERGIES: PEANUTS; MEDICATION: INHALER; NOTES: CALL HER MOTHER FIRST",
    );
    expect(printed({ healthConditions: null, healthMedication: "Inhaler" })).toBe("MEDICATION: INHALER");
    expect(printed({ healthConditions: null })).toBe("");
  });

  it("formats like the template: capitals, DD-MM-YYYY dates, e-mail as typed", () => {
    expect(value(s, "Date of admission")).toBe("11-11-2026");
    expect(value(s, "Admitted program")).toBe("RAIZ JUNIOR SCHOLAR");
    expect(value(s, "Admission number")).toBe("RZ-2024-118");
    expect(value(s, "Admitted class")).toBe("GRADE-7");
    expect(value(s, "Admission type")).toBe("RE-REGISTRATION");
    expect(value(s, "Name of the student")).toBe("AISHA RAHMAN");
    expect(value(s, "Date of birth")).toBe("14-05-2014");
    expect(value(s, "Gender")).toBe("GIRL");
    expect(value(s, "Nationality & state")).toBe("INDIAN, KERALA");
    expect(value(s, "Email ID")).toBe("Khalid.R@example.com");
    expect(value(s, "Valid upto")).toBe("20-08-2029");
    expect(value(s, "Name of the father")).toBe("KHALID RAHMAN");
    expect(value(s, "Profession", 1)).toBe("TEACHER");
    expect(value(s, "Mobile number", 2)).toBe("+971 55 000 0002");
    expect(value(s, "Medical information")).toBe("NIL");
    expect(value(s, "Transportation required")).toBe("YES");
    expect(value(s, "Area")).toBe("BANIYAS");
    expect(value(s, "Pick/drop point (villa address)")).toBe("VILLA 14, STREET 9, BANIYAS WEST");
    expect(value(s, "Transportation fee / month")).toBe("330");
  });

  it("fee particulars are exactly the engine's letter lines: the figures on the Fees tab", () => {
    expect(s.fees).toEqual(computeFeePlan(aisha).letter);
    const { left, right, discounts } = splitFees(s.fees);
    expect(left.map((l) => l.label)).toEqual([
      "Registration fee",
      "Books & activity fee",
      "Uniform fee",
      "Transportation fee / year",
      "Robotics club fee / year",
    ]);
    expect(right).toEqual([
      { label: "Term 1 fee", value: "1,577" },
      { label: "Term 2 fee", value: "2,102" },
      { label: "Term 3 fee", value: "1,576" },
      { label: "Total tuition fee", value: "5,255" },
      { label: "Total fee", value: "9,655" },
    ]);
    expect(discounts).toEqual([
      { label: "Sibling discount", value: "10% on tuition fee" },
      { label: "Staff child discount", value: "5% + AED 100 on tuition fee" },
    ]);
  });

  it("a student without discounts gets no discount line", () => {
    expect(splitFees(buildLetterSnapshot(facts({ fees: computeFeePlan(daniel) })).fees).discounts).toEqual([]);
  });

  it("no transport: NO, the area still printed, no pick/drop point and no monthly fee", () => {
    const n = buildLetterSnapshot(
      facts({
        transport: { optIn: false, areaName: "Baniyas", pickupPoint: null },
        fees: computeFeePlan({ ...aisha, transport: null }),
      }),
    );
    expect(value(n, "Transportation required")).toBe("NO");
    expect(value(n, "Area")).toBe("BANIYAS");
    expect(value(n, "Pick/drop point (villa address)")).toBe("");
    expect(value(n, "Transportation fee / month")).toBe("");
  });

  it("a parent the form does not name prints blank rows; a pickup point wins over the villa", () => {
    const n = buildLetterSnapshot(
      facts({
        guardians: facts().guardians.filter((g) => g.relation === "father"),
        transport: { optIn: true, areaName: "Baniyas", pickupPoint: "Gate 2" },
      }),
    );
    expect(value(n, "Name of the mother")).toBe("");
    expect(value(n, "Pick/drop point (villa address)")).toBe("GATE 2");
  });
});

describe("layoutRows: the template's lines", () => {
  it("pairs fields, a wide field stands alone (wireframe screen 7)", () => {
    const s = buildLetterSnapshot(facts());
    const labels = (title: string) =>
      layoutRows(s.sections.find((x) => x.title === title)!.rows).map((line) => line.map((r) => r.label));
    expect(labels("Student details")).toEqual([
      ["Name of the student"],
      ["Date of birth", "Gender"],
      ["Nationality & state", "Email ID"],
      ["Emirates ID number", "Valid upto"],
      ["Mobile number", "WhatsApp number"],
    ]);
    expect(labels("Conveyance information")).toEqual([
      ["Transportation required", "Area"],
      ["Pick/drop point (villa address)"],
      ["Transportation fee / month"],
    ]);
  });
});

describe("contentHash: a new version only when a printed detail changes", () => {
  const h = contentHash(buildLetterSnapshot(facts()));

  it("same facts, same hash", () => {
    expect(contentHash(buildLetterSnapshot(facts()))).toBe(h);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it("each printed detail moves it", () => {
    const changed: Partial<LetterFacts>[] = [
      { fees: computeFeePlan({ ...aisha, diff: { overrides: { uniform: 100, robotics: 50 } } }) },
      { student: { ...facts().student, mobile: "+971 50 999 9999" } },
      { student: { ...facts().student, photoPath: "applications/a/photo-2.jpg" } },
      { institution: { ...facts().institution, letterheadPath: "institutions/x/letterhead-def.png" } },
      { gradeName: "GRADE-8" },
      { yearLabel: "2028-2029" },
    ];
    for (const over of changed) expect(contentHash(buildLetterSnapshot(facts(over)))).not.toBe(h);
  });

  it("with a letterhead, the address and logo (not printed) do not move it", () => {
    const other = { ...facts().institution, address: "Elsewhere", logoPath: "institutions/x/logo-new.png" };
    expect(contentHash(buildLetterSnapshot(facts({ institution: other })))).toBe(h);
  });

  it("the fee plan's arithmetic that does not reach the letter does not move it", () => {
    // the yearly table is on the Fees tab, not the letter: same letter lines, same hash
    const fees = { ...computeFeePlan(aisha), yearly: [] };
    expect(contentHash(buildLetterSnapshot(facts({ fees })))).toBe(h);
  });
});

// The "Register" redesign (1 Dec 2026) is letter-3. letter-1 and letter-2 are on test letters only and print in it
// until the go-live wipe (plan doc-redesign §5); an unknown id is still refused.
describe("letter templates", () => {
  const none = { letterhead: null, logo: null, photo: null };
  const pdf = async (template: string, snap = buildLetterSnapshot(facts()), images: LetterImages = none) =>
    (await renderLetterPdf(snap, images, template)).toString("latin1");
  const pages = (doc: string) => doc.match(/\/Type\s*\/Page\b/g)?.length ?? 0;

  it("letter-4 prints in Poppins, its amounts in Poppins Tabular, on one page; the older ids print it too", async () => {
    expect(LETTER_TEMPLATE).toBe("letter-4");
    const doc = await pdf("letter-4");
    for (const face of ["Poppins-Regular", "Poppins-SemiBold", "PoppinsTabular-Regular"])
      expect(doc).toMatch(new RegExp(`/BaseFont\\s*/[A-Z]{6}\\+${face}\\b`));
    expect(pages(doc)).toBe(1);
    for (const old of ["letter-1", "letter-2", "letter-3"]) expect(pages(await pdf(old))).toBe(1);
  }, 30_000);

  it("stays one page with an uploaded letterhead, a long name, email, school, address and medical note", async () => {
    const letterhead = await sharp({ create: { width: 2000, height: 300, channels: 3, background: "#ffffff" } })
      .png()
      .toBuffer();
    const snap = buildLetterSnapshot(
      facts({
        student: {
          ...facts().student,
          fullName: "Mohammed Abdulrahman Al Example Hashimi",
          email: "mohammed.abdulrahman1985@example.com",
          previousSchool: "The Example International Private School, Abu Dhabi",
          villaDetails: "Villa 214, Street 19, Sector E-12, Mohammed Bin Zayed City, near the Example Park gate 3",
          healthConditions: "Mild asthma; inhaler kept in the school bag. Allergic to peanuts.",
        },
      }),
    );
    expect(pages(await pdf("letter-4", snap, { ...none, letterhead }))).toBe(1);
  }, 30_000);

  it("refuses a template it has no renderer for", async () => {
    await expect(pdf("letter-0")).rejects.toThrow("No renderer for template letter-0");
  });
});
