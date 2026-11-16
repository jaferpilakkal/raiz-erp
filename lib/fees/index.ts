// Fee engine: pure, integer-only. Contract and goldens in docs/data-model.md §7. No I/O, no imports outside lib/fees.
import type {
  Aed,
  Discount,
  FeeInput,
  FeeLine,
  FeePlan,
  FeeWarning,
  LetterLine,
  TuitionBreakdown,
  YearRow,
} from "./types";

export type * from "./types";

/** Requirements §4.6: 10% off tuition when an elder sibling is an active student, once the officer verifies it. */
export const SIBLING_DISCOUNT: Discount = { kind: "sibling", name: "Sibling", percent: 10, flat: 0 };

const TERM_MONTHS = [3, 4, 3] as const; // 10 billable months
const MONTHS = TERM_MONTHS[0] + TERM_MONTHS[1] + TERM_MONTHS[2];
const aed = new Intl.NumberFormat("en-US");

/** `pct`% of `x` in whole dirhams, halves rounded up. */
const pctOf = (x: Aed, pct: number) => Math.floor((x * pct + 50) / 100);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** Annual tuition → minus total percent → minus flat → 30/40/30, term 3 takes the remainder. Never below 0. */
export function tuitionBreakdown(annual: Aed, discounts: Discount[] = []): TuitionBreakdown {
  const totalPercent = sum(discounts.map((d) => d.percent));
  const percentAmount = pctOf(annual, totalPercent);
  const flatAmount = sum(discounts.map((d) => d.flat));
  const net = Math.max(0, annual - percentAmount - flatAmount);
  const t1 = pctOf(net, 30);
  const t2 = pctOf(net, 40);
  return { annual, totalPercent, percentAmount, flatAmount, net, terms: [t1, t2, net - t1 - t2] };
}

export function computeFeePlan({ structure, admissionType, transport, diff = {}, discounts = [] }: FeeInput): FeePlan {
  const overrides = diff.overrides ?? {};
  const removed = new Set(diff.removed ?? []);
  const added = diff.added ?? [];
  const amounts = [
    structure.tuition.annualNew,
    structure.tuition.annualRereg,
    ...structure.feeTypes.map((f) => f.amount),
    ...Object.values(overrides),
    ...added.map((a) => a.amount),
    transport?.monthly ?? 0,
    ...discounts.flatMap((d) => [d.percent, d.flat]),
  ];
  if (!amounts.every((n) => Number.isSafeInteger(n) && n >= 0)) throw new RangeError("Fees are whole dirhams ≥ 0");
  if (removed.has("tuition")) throw new Error("Tuition cannot be removed");
  const isNew = admissionType === "new";

  // Overrides and removals of keys the structure no longer has are ignored: the line no longer exists.
  const lines: FeeLine[] = [];
  const std = (key: string, standard: Aed) =>
    key in overrides
      ? { amount: overrides[key], standardAmount: standard, overridden: true }
      : { amount: standard, standardAmount: standard, overridden: false };
  const push = (line: Omit<FeeLine, "annual">) => {
    if (!removed.has(line.key))
      lines.push({ ...line, annual: line.basis === "monthly" ? line.amount * MONTHS : line.amount });
  };

  for (const f of structure.feeTypes) {
    const selected = f.appliesTo === "selected";
    if (selected && !(f.key in overrides)) continue; // a selected fee type appears once set for this student
    const standard = f.appliesTo === "new_admissions" && !isNew ? 0 : f.amount;
    push({ key: f.key, kind: "fee_type", label: f.label, basis: f.basis, ...std(f.key, standard), added: selected });
  }
  for (const a of added) push({ ...a, kind: "adhoc", standardAmount: null, overridden: false, added: true });
  if (transport) {
    const t = std("transport", transport.monthly);
    push({
      key: "transport",
      kind: "transport",
      label: "Transportation fee",
      basis: "monthly",
      ...t,
      added: false,
      area: transport.area,
    });
  }
  const t = std("tuition", isNew ? structure.tuition.annualNew : structure.tuition.annualRereg);
  const tuition = tuitionBreakdown(t.amount, discounts);
  lines.push({
    key: "tuition",
    kind: "tuition",
    label: "Tuition fee",
    basis: "termly",
    ...t,
    added: false,
    annual: tuition.net,
  });
  if (new Set(lines.map((l) => l.key)).size !== lines.length) throw new Error("Duplicate fee line key");

  const oneTime = sum(lines.filter((l) => l.basis === "one_time").map((l) => l.amount));
  const monthly = sum(lines.filter((l) => l.basis === "monthly").map((l) => l.amount));
  const year = oneTime + monthly * MONTHS + tuition.net;

  const yearly: YearRow[] = [
    { when: "On admission", months: null, tuition: null, monthly: null, total: oneTime },
    ...TERM_MONTHS.map((months, i) => ({
      when: `Term ${i + 1}`,
      months,
      tuition: tuition.terms[i],
      monthly: monthly * months,
      total: tuition.terms[i] + monthly * months,
    })),
    { when: "Year", months: MONTHS, tuition: tuition.net, monthly: monthly * MONTHS, total: year },
  ];

  // Letter order (wireframe screen 7): one-time fees, transport / year, other monthly fees / year, terms, totals.
  const group = (l: FeeLine) => (l.basis === "one_time" ? 0 : l.kind === "transport" ? 1 : 2);
  const letter: LetterLine[] = [
    ...lines
      .filter((l) => l.kind !== "tuition")
      .sort((a, b) => group(a) - group(b))
      .map((l) => ({ label: l.basis === "monthly" ? `${l.label} / year` : l.label, value: aed.format(l.annual) })),
    ...tuition.terms.map((x, i) => ({ label: `Term ${i + 1} fee`, value: aed.format(x) })),
    { label: "Total tuition fee", value: aed.format(tuition.net) },
    { label: "Total fee", value: aed.format(year) },
    ...discounts
      .filter((d) => d.percent > 0 || d.flat > 0)
      .map((d) => ({
        label: `${d.name} discount`,
        value: `${[d.percent > 0 && `${d.percent}%`, d.flat > 0 && `AED ${aed.format(d.flat)}`].filter(Boolean).join(" + ")} on tuition fee`,
      })),
  ];

  const warnings: FeeWarning[] = [];
  if (tuition.totalPercent > 100) warnings.push("percent_over_100");
  if (tuition.annual - tuition.percentAmount - tuition.flatAmount < 0) warnings.push("discount_exceeds_tuition");

  return {
    lines,
    tuition,
    totals: { oneTime, monthlyPerMonth: monthly, monthlyPerYear: monthly * MONTHS, tuition: tuition.net, year },
    yearly,
    letter,
    warnings,
  };
}
