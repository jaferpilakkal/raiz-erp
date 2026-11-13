// Fictional fee fixtures: the wireframe v1.0 students. Fee figures are the FEE QUOTATIONS sheet, AY 2027–2028.
import type { FeeInput, FeeStructure } from "../lib/fees/types";

export const sibling = { kind: "sibling", name: "Sibling", percent: 10, flat: 0 } as const;

/** Raiz Learning Centre, GRADE-7. "Robotics club" is the wireframe's made-up example fee type, never seeded. */
export const lcGrade7: FeeStructure = {
  tuition: { annualNew: 6800, annualRereg: 6300 },
  feeTypes: [
    { key: "registration", label: "Registration fee", basis: "one_time", appliesTo: "new_admissions", amount: 200 },
    { key: "books", label: "Books & activity fee", basis: "one_time", appliesTo: "all_in_grade", amount: 600 },
    { key: "uniform", label: "Uniform fee", basis: "one_time", appliesTo: "all_in_grade", amount: 350 },
    { key: "robotics", label: "Robotics club fee", basis: "monthly", appliesTo: "selected", amount: 50 },
  ],
};

/** Raiz Global, KG-1 (Raiz Buds). */
export const globalKg1: FeeStructure = {
  tuition: { annualNew: 6000, annualRereg: 6000 },
  feeTypes: [
    { key: "registration", label: "Registration fee", basis: "one_time", appliesTo: "new_admissions", amount: 200 },
    { key: "books", label: "Books & activity fee", basis: "one_time", appliesTo: "all_in_grade", amount: 400 },
    { key: "uniform", label: "Uniform fee", basis: "one_time", appliesTo: "all_in_grade", amount: 300 },
  ],
};

/** GRADE-7 re-registration, uniform set to 0, robotics added, Baniyas, sibling + "Staff child" 5% + AED 100. */
export const aisha: FeeInput = {
  structure: lcGrade7,
  admissionType: "re_registration",
  transport: { area: "Baniyas", monthly: 330 },
  diff: { overrides: { uniform: 0, robotics: 50 } },
  discounts: [sibling, { kind: "officer", name: "Staff child", percent: 5, flat: 100 }],
};

/** KG-1 new admission, Al Wathba, no discount. */
export const daniel: FeeInput = {
  structure: globalKg1,
  admissionType: "new",
  transport: { area: "Al Wathba", monthly: 380 },
};

/** GRADE-7 re-registration, no transport, no discount. */
export const hannah: FeeInput = { structure: lcGrade7, admissionType: "re_registration", transport: null };
