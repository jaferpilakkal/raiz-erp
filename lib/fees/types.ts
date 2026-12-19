// Fee engine types. Pure data; mirrors the masters (M2) and fee_plan tables (M5) in docs/data-model.md.
import type { FeeYear, Term } from "./terms";

/** Whole dirhams (AED): a non-negative integer. Never fils, never floats. */
export type Aed = number;

export type AdmissionType = "new" | "re_registration";
export type ChargeBasis = "one_time" | "monthly";

/** One fee type as the structure prices it for this institution, year and grade (fee_type + fee_type_amount). */
export type FeeTypeRate = {
  key: string; // fee_type.id
  label: string; // what the letter prints, e.g. "Books & activity fee"
  basis: ChargeBasis;
  appliesTo: "all_in_grade" | "new_admissions" | "selected";
  amount: Aed; // per month when monthly
  /** The months a monthly fee charges (owner, 7 Dec 2026); absent = every month the year bills. */
  months?: number;
  /** The term a one-time fee falls in; absent = Term 1. */
  term?: Term;
};

/** The fee structure for one institution + academic year + grade. Only fee types that apply to the grade. */
export type FeeStructure = {
  tuition: { annualNew: Aed; annualRereg: Aed };
  feeTypes: FeeTypeRate[]; // in sort order
};

/** The student's own changes before approval: the overridden, removed and added fee_plan_line rows. */
export type PlanDiff = {
  /** Amount set for this student by line key ("tuition", "transport", "transport:<areaId>" or a fee type key). Setting a `selected` fee type adds it. */
  overrides?: Record<string, Aed>;
  /** Line keys removed for this student. Tuition cannot be removed. */
  removed?: string[];
  /** One-off lines added for this student. */
  added?: { key: string; label: string; basis: ChargeBasis; amount: Aed }[];
  /** Ticked months by line key, a month mask (`FeeYear`). Monthly and tuition lines; absent = the fee type's own months, else all. */
  months?: Record<string, number>;
  /** The term of each one-time line by key; absent = the fee type's own term, else Term 1. */
  terms?: Record<string, Term>;
  /** A month's own figure by line key (owner, 7 Dec 2026): a slot per month by its place in the year, null = the usual figure. */
  monthAmounts?: Record<string, (Aed | null)[]>;
};

export type Discount = { kind: "sibling" | "officer"; name: string; percent: number; flat: Aed };

export type FeeInput = {
  /** The year the months count from: a plan's own once approved, else the institution's (ADR-050). */
  year: FeeYear;
  structure: FeeStructure;
  admissionType: AdmissionType;
  /** The chosen area's monthly rate; null when the student does not take transport. */
  transport: { area: string; monthly: Aed; areaId?: string } | null;
  /** Later areas of the same plan, in sort order; each is its own line keyed `transport:<areaId>` (plan M13 decision 1). */
  moreTransport?: { areaId: string; area: string; monthly: Aed }[];
  diff?: PlanDiff;
  discounts?: Discount[];
};

export type FeeLine = {
  key: string;
  kind: "tuition" | "fee_type" | "transport" | "adhoc";
  label: string;
  basis: ChargeBasis | "termly";
  amount: Aed; // per month for monthly; annual before discounts for tuition
  annual: Aed; // the year's cost: one-time amount, monthly × its months, or net tuition
  standardAmount: Aed | null; // what the structure says; null for one-off lines
  overridden: boolean;
  added: boolean;
  area?: string; // transport only
  areaId?: string; // a transport line's own area; absent on the first when the plan predates M13 (freezePlan uses the form's)
  months: number; // ticked-months mask; every billed month for one-time lines
  term?: Term; // one-time lines only
  /** A month's own figure for this student, by its place in the year (null = the usual figure); absent when none. */
  monthAmounts?: (Aed | null)[];
};

export type TuitionBreakdown = {
  annual: Aed; // before discounts
  totalPercent: number;
  percentAmount: Aed;
  flatAmount: Aed;
  net: Aed;
  terms: [Aed, Aed, Aed];
};

export type YearRow = { when: string; months: number | null; tuition: Aed | null; monthly: Aed | null; total: Aed };

export type LetterLine = { label: string; value: string };

export type FeeWarning = "percent_over_100" | "discount_exceeds_tuition";

export type FeePlan = {
  year: FeeYear; // the input's
  lines: FeeLine[];
  tuition: TuitionBreakdown;
  totals: { oneTime: Aed; monthlyPerMonth: Aed; monthlyPerYear: Aed; tuition: Aed; year: Aed };
  /** What is billed with each term: its one-time fees, ticked monthly fees and ticked tuition. */
  terms: [Aed, Aed, Aed];
  yearly: YearRow[]; // On admission, Term 1, Term 2, Term 3, Year
  letter: LetterLine[]; // fee particulars, then one line per discount given
  warnings: FeeWarning[];
};
