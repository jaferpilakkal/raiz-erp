import { describe, expect, it } from "vitest";
import {
  changedSections,
  changedWords,
  childNumber,
  correctedSections,
  questionState,
  recordOnly,
  reregTable,
  withSibling,
  type ReregValues,
} from "@/lib/applications/rereg";
import type { FeeInput } from "@/lib/fees";
import { aprilYear } from "../../../tests/factories";

const was: ReregValues = {
  email: "parent@example.com",
  fatherMobile: "+971500000101",
  fatherWhatsapp: null,
  fatherEmail: null,
  motherMobile: "+971500000111",
  motherWhatsapp: null,
  motherEmail: null,
  areaId: "baniyas",
  villaDetails: "Villa 12",
  transportOptIn: false,
  pickupPoint: null,
  healthConditions: "NIL",
  healthAllergies: null,
  healthMedication: "",
  emiratesId: "784-2015-1234567-1",
  emiratesIdValidTo: "2028-03-03",
};
const nothing = { pin: false, photo: false, emiratesId: false };
const changed = (now: Partial<ReregValues>, over: Partial<ReregValues> = {}, sent = nothing) =>
  changedSections({ ...was, ...over }, { ...was, ...over, ...now }, sent);

describe("what the office corrects on an answer's form (Y6)", () => {
  const form = {
    studentName: "Aisha",
    fatherName: "Imran",
    motherName: null,
    email: "a@example.com",
    medicalInfo: "NIL",
  };
  it("counts as changed, beside what the parent changed, in the drawing's order", () => {
    expect(correctedSections(["photo"], form, { ...form, email: "b@example.com" })).toEqual([
      "contacts",
      "email",
      "photo",
    ]);
    expect(correctedSections(["home"], form, { medicalInfo: "Asthma" })).toEqual(["home", "health"]);
  });
  it("is nothing when the section is saved as it stood, a blank written as NIL included", () => {
    expect(correctedSections([], form, { ...form, medicalInfo: null, email: undefined })).toEqual([]);
    expect(recordOnly({ previousSchool: null }, { previousSchool: "NIL" })).toBeUndefined();
  });
  it("is refused for what is the record's own: a name, or a number of a parent who is not on it", () => {
    expect(recordOnly(form, { ...form, studentName: "Aisha R" })).toBe("studentName");
    expect(recordOnly(form, { motherMobile: "+971500000009" })).toBe("motherMobile");
    expect(recordOnly(form, { fatherMobile: "+971500000009", email: "b@example.com" })).toBeUndefined();
  });
});

describe("changedSections", () => {
  it("says nothing changed when nothing did, however a blank health answer is written", () => {
    expect(changed({})).toEqual([]);
    expect(changed({ healthConditions: null, healthAllergies: "None", healthMedication: "nil" })).toEqual([]);
  });

  it("a new address is Home, and Transport too only for a rider picked up at the address", () => {
    expect(changed({ villaDetails: "Villa 40" })).toEqual(["home"]);
    const rides = { transportOptIn: true };
    expect(changed({ villaDetails: "Villa 40" }, rides)).toEqual(["home", "transport"]);
    // a pick-up point of its own does not move with the address
    expect(changed({ villaDetails: "Villa 40" }, { ...rides, pickupPoint: "At the mosque" })).toEqual(["home"]);
    // a point typed as the address is the same point
    expect(changed({ pickupPoint: "Villa 12" }, rides)).toEqual([]);
  });

  it("a pin or a point counts only for a child who rides", () => {
    const sent = { ...nothing, pin: true };
    expect(changed({}, { transportOptIn: true }, sent)).toEqual(["transport"]);
    expect(changed({}, {}, sent)).toEqual([]);
    expect(changed({ pickupPoint: "At the mosque" })).toEqual([]);
  });

  it("a new login email is Contacts, and said apart, since only then is it written on the record", () => {
    expect(changed({ email: "new@example.com" })).toEqual(["contacts", "email"]);
    expect(changed({ fatherMobile: "+971500000109" })).toEqual(["contacts"]);
    expect(changed({}, {}, { ...nothing, own: true } as typeof nothing)).toEqual(["contacts"]);
    expect(changedWords(["contacts", "email", "home"])).toBe("Contacts, Home");
    expect(changedWords([])).toBe("Nothing");
  });

  it("a new Emirates ID date or file is Emirates ID, and a new photo is Photo", () => {
    expect(changed({ emiratesIdValidTo: "2031-03-03" })).toEqual(["emirates_id"]);
    expect(changed({}, {}, { pin: false, photo: true, emiratesId: true })).toEqual(["emirates_id", "photo"]);
  });

  it("names them in the order of the page", () => {
    expect(
      changed(
        {
          healthAllergies: "Peanuts",
          transportOptIn: true,
          villaDetails: "Villa 40",
          email: "new@example.com",
          emiratesId: "784-2015-7654321-1",
        },
        {},
        { pin: false, photo: true, emiratesId: false },
      ),
    ).toEqual(["contacts", "email", "home", "transport", "health", "emirates_id", "photo"]);
  });
});

describe("childNumber", () => {
  const father = (now: string | null) => ({ was: "+971500000101", now });
  const mother = { was: "+971500000111", now: "+971500000111" };

  it("follows the parent whose number it was", () => {
    expect(childNumber("+971500000101", [father("+971500000202"), mother])).toBe("+971500000202");
  });
  it("stays when it is nobody's, or that parent's number is left empty", () => {
    expect(childNumber("+971509999999", [father("+971500000202"), mother])).toBe("+971509999999");
    expect(childNumber("+971500000101", [father(null), mother])).toBe("+971500000101");
  });
  it("falls to a parent's when the child has none, and to none when nobody has one", () => {
    expect(childNumber(null, [father(null), mother])).toBe("+971500000111");
    expect(childNumber(null, [father(null)])).toBeNull();
  });
});

describe("questionState", () => {
  const closes = "2028-02-10";
  const after = "2028-02-11";
  const q = (answer: "re_register" | "not_coming_back" | null, formStatus: string | null = null, placed = false) => ({
    answer,
    formStatus,
    placed,
    closes,
  });
  const cases: [string, Parameters<typeof questionState>[0], [string, boolean], [string, boolean]][] = [
    ["nobody answered", q(null), ["ask", true], ["call", false]],
    ["sent", q("re_register", "submitted"), ["sent", true], ["sent", false]],
    ["sent, more asked", q("re_register", "needs_info"), ["sent", true], ["sent", false]],
    ["rejected by the office", q("re_register", "rejected"), ["call", false], ["call", false]],
    ["not coming back", q("not_coming_back"), ["not_coming", true], ["not_coming", false]],
    ["approved", q("re_register", "approved", true), ["placed", false], ["placed", false]],
    ["approved over an earlier no", q("not_coming_back", null, true), ["placed", false], ["placed", false]],
  ];
  for (const [name, question, on, past] of cases)
    it(name, () => {
      expect(questionState(question, closes)).toEqual({ state: on[0], open: on[1] });
      expect(questionState(question, after)).toEqual({ state: past[0], open: past[1] });
    });
});

/** The figures of the drawing (Y4). */
const input: FeeInput = {
  year: aprilYear,
  structure: {
    tuition: { annualNew: 6500, annualRereg: 6000 },
    feeTypes: [
      { key: "registration", label: "Registration fee", basis: "one_time", appliesTo: "new_admissions", amount: 200 },
      { key: "books", label: "Books and activity", basis: "one_time", appliesTo: "all_in_grade", amount: 500 },
      { key: "uniform", label: "Uniform", basis: "one_time", appliesTo: "all_in_grade", amount: 350 },
    ],
  },
  admissionType: "re_registration",
  transport: null,
};

describe("reregTable", () => {
  it("gives the drawing's year and terms, with no line for a fee that costs nothing", () => {
    const t = reregTable(input, { area: "Baniyas", monthly: 330 });
    expect(t.lines.map((l) => [l.label, l.amount])).toEqual([
      ["Books and activity", 500],
      ["Uniform", 350],
      ["Transport, 10 months", 3300],
      ["Tuition", 6000],
    ]);
    expect(t.year).toBe(10150);
    expect(t.terms).toEqual([3640, 3720, 2790]);
  });

  it("without transport has no transport line", () => {
    const t = reregTable(input, null);
    expect(t.lines.map((l) => l.label)).toEqual(["Books and activity", "Uniform", "Tuition"]);
    expect(t.year).toBe(6850);
  });

  it("gives the sibling discount once", () => {
    const once = withSibling(input);
    expect(withSibling(once).discounts).toEqual(once.discounts);
    expect(once.discounts).toHaveLength(1);
    expect(reregTable(withSibling(once), null).year).toBe(6250);
  });
});
