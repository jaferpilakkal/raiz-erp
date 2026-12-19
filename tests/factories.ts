// Fictional fee fixtures: the wireframe v1.0 students. Fee figures are the FEE QUOTATIONS sheet, AY 2027–2028.
import type { FeeYear } from "../lib/fees/terms";
import type { FeeInput, FeeStructure } from "../lib/fees/types";

/** Today's year: 1 April, billed April to June (Term 1), September to December and January to March. */
export const aprilYear: FeeYear = { startDate: "2027-04-01", termMonths: [0b111, 0b1111 << 5, 0b111 << 9] };
/** A mask over its ten billed months (bit 0 = April … bit 9 = March) as the year counts them, July and August included. */
export const ten = (mask: number) => (mask & 0b111) | ((mask >> 3) << 5);
/** Ten figures in the same order as a slot per calendar month; July and August have none. */
export const tenSlots = <T>(figures: readonly (T | null)[]) => [
  ...figures.slice(0, 3),
  null,
  null,
  ...figures.slice(3),
];
/** A year from 1 September to 30 June, billed all ten months: terms from September, January and April. */
export const septemberYear: FeeYear = { startDate: "2027-09-01", termMonths: [0b1111, 0b111 << 4, 0b111 << 7] };

/** What approval writes on a fee plan: the moment, and the year's months it keeps (ADR-050). */
export const frozenPlan = (year: FeeYear = aprilYear) => ({
  frozenAt: new Date(),
  monthsFrom: year.startDate,
  termMonths: year.termMonths,
});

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
  year: aprilYear,
  structure: lcGrade7,
  admissionType: "re_registration",
  transport: { area: "Baniyas", monthly: 330 },
  diff: { overrides: { uniform: 0, robotics: 50 } },
  discounts: [sibling, { kind: "officer", name: "Staff child", percent: 5, flat: 100 }],
};

/** KG-1 new admission, Al Wathba, no discount. */
export const daniel: FeeInput = {
  year: aprilYear,
  structure: globalKg1,
  admissionType: "new",
  transport: { area: "Al Wathba", monthly: 380 },
};

/** GRADE-7 re-registration, no transport, no discount. */
export const hannah: FeeInput = {
  year: aprilYear,
  structure: lcGrade7,
  admissionType: "re_registration",
  transport: null,
};
