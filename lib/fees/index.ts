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
import { billedMonths, bitsOf, EVERY_MONTH, monthSplit, type Term } from "./terms";

export type * from "./types";

/** Requirements §4.6: 10% off tuition when a sibling who joined Raiz earlier has a place in the form's school year (age not checked), once the officer verifies it. */
export const SIBLING_DISCOUNT: Discount = { kind: "sibling", name: "Sibling", percent: 10, flat: 0 };

/** "Staff child" → "Staff child discount"; a name that already ends in "discount" (the wireframe's example) stays. */
export const discountLabel = (name: string) =>
  /\bdiscount$/i.test(name.trim()) ? name.trim() : `${name.trim()} discount`;

const TERMS = [1, 2, 3] as const;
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

export function computeFeePlan({
  year: feeYear,
  structure,
  admissionType,
  transport,
  moreTransport = [],
  diff = {},
  discounts = [],
}: FeeInput): FeePlan {
  const billed = billedMonths(feeYear.termMonths);
  /** Ticked months of `mask` that fall in term `t`, as bit indexes. */
  const tickedIn = (mask: number, t: Term) => bitsOf(mask & feeYear.termMonths[t - 1]);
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
    ...moreTransport.map((t) => t.monthly),
    ...discounts.flatMap((d) => [d.percent, d.flat]),
  ];
  const figures = Object.values(diff.monthAmounts ?? {});
  if (figures.some((f) => f.length > 31)) throw new RangeError("A year has at most 31 months");
  amounts.push(...figures.flat().filter((n) => n !== null));
  if (!amounts.every((n) => Number.isSafeInteger(n) && n >= 0)) throw new RangeError("Fees are whole dirhams ≥ 0");
  if (removed.has("tuition")) throw new Error("Tuition cannot be removed");
  const isNew = admissionType === "new";

  // Overrides and removals of keys the structure no longer has are ignored: the line no longer exists.
  const lines: FeeLine[] = [];
  const std = (key: string, standard: Aed) =>
    key in overrides
      ? { amount: overrides[key], standardAmount: standard, overridden: true }
      : { amount: standard, standardAmount: standard, overridden: false };
  const own = new Map(structure.feeTypes.map((f) => [f.key, f]));
  const push = (line: Omit<FeeLine, "annual" | "months" | "term">) => {
    if (removed.has(line.key)) return;
    const type = line.kind === "fee_type" ? own.get(line.key) : undefined;
    const mask =
      billed & (line.basis === "monthly" ? (diff.months?.[line.key] ?? type?.months ?? EVERY_MONTH) : EVERY_MONTH);
    const monthAmounts = line.basis === "monthly" ? diff.monthAmounts?.[line.key] : undefined;
    lines.push({
      ...line,
      months: mask,
      ...(line.basis === "one_time" && { term: diff.terms?.[line.key] ?? type?.term ?? 1 }),
      ...(monthAmounts && { monthAmounts }),
      annual:
        line.basis === "monthly"
          ? sum(TERMS.flatMap((t) => tickedIn(mask, t).map((b) => monthAmounts?.[b] ?? line.amount)))
          : line.amount,
    });
  };

  for (const f of structure.feeTypes) {
    const selected = f.appliesTo === "selected";
    if (selected && !(f.key in overrides)) continue; // a selected fee type appears once set for this student
    const standard = f.appliesTo === "new_admissions" && !isNew ? 0 : f.amount;
    push({ key: f.key, kind: "fee_type", label: f.label, basis: f.basis, ...std(f.key, standard), added: selected });
  }
  for (const a of added) push({ ...a, kind: "adhoc", standardAmount: null, overridden: false, added: true });
  const areas = [
    ...(transport ? [{ key: "transport", ...transport }] : []),
    ...moreTransport.map((m) => ({ key: `transport:${m.areaId}`, areaId: m.areaId, area: m.area, monthly: m.monthly })),
  ];
  for (const { key, monthly, ...rest } of areas)
    push({
      key,
      kind: "transport",
      label: "Transportation fee",
      basis: "monthly",
      ...std(key, monthly),
      added: false,
      ...rest,
    });
  const t = std("tuition", isNew ? structure.tuition.annualNew : structure.tuition.annualRereg);
  const tuition = tuitionBreakdown(t.amount, discounts);
  const tuitionMask = billed & (diff.months?.tuition ?? EVERY_MONTH);
  const tuitionFigures = diff.monthAmounts?.tuition;
  // Each term's tuition is shared over its months; only the ticked months are billed, each at its share or its own figure.
  const tuitionTerms = TERMS.map((term, i) => {
    const bits = tickedIn(billed, term);
    const shares = monthSplit(tuition.terms[i], bits.length);
    return sum(bits.flatMap((b, j) => (tuitionMask & (1 << b) ? [tuitionFigures?.[b] ?? shares[j]] : [])));
  }) as [Aed, Aed, Aed];
  const tuitionNet = sum(tuitionTerms);
  lines.push({
    key: "tuition",
    kind: "tuition",
    label: "Tuition fee",
    basis: "termly",
    ...t,
    added: false,
    months: tuitionMask,
    ...(tuitionFigures && { monthAmounts: tuitionFigures }),
    annual: tuitionNet,
  });
  if (new Set(lines.map((l) => l.key)).size !== lines.length) throw new Error("Duplicate fee line key");

  const oneTimeLines = lines.filter((l) => l.basis === "one_time");
  const monthlyLines = lines.filter((l) => l.basis === "monthly");
  const oneTime = sum(oneTimeLines.map((l) => l.amount));
  const monthly = sum(monthlyLines.map((l) => l.amount));
  const monthlyIn = (t: Term) =>
    sum(monthlyLines.flatMap((l) => tickedIn(l.months, t).map((b) => l.monthAmounts?.[b] ?? l.amount)));
  const monthlyYear = sum(TERMS.map(monthlyIn));
  const year = oneTime + monthlyYear + tuitionNet;

  const terms = TERMS.map(
    (t, i) => sum(oneTimeLines.filter((l) => l.term === t).map((l) => l.amount)) + monthlyIn(t) + tuitionTerms[i],
  ) as [Aed, Aed, Aed];

  const yearly: YearRow[] = [
    { when: "On admission", months: null, tuition: null, monthly: null, total: oneTime },
    ...TERMS.map((t, i) => ({
      when: `Term ${t}`,
      months: tickedIn(tuitionMask, t).length,
      tuition: tuitionTerms[i],
      monthly: monthlyIn(t),
      total: tuitionTerms[i] + monthlyIn(t),
    })),
    { when: "Year", months: bitsOf(tuitionMask).length, tuition: tuitionNet, monthly: monthlyYear, total: year },
  ];

  // Letter order (wireframe screen 7): one-time fees, transport / year, other monthly fees / year, terms, totals.
  const group = (l: FeeLine) => (l.basis === "one_time" ? 0 : l.kind === "transport" ? 1 : 2);
  const particulars = lines
    .filter((l) => l.kind !== "tuition")
    .sort((a, b) => group(a) - group(b))
    .map((l) => ({ label: l.basis === "monthly" ? `${l.label} / year` : l.label, annual: l.annual, kind: l.kind }));
  const letter: LetterLine[] = [
    ...particulars // the areas' transport lines print as one line: their sum
      .filter((l, i) => l.kind !== "transport" || i === particulars.findIndex((x) => x.kind === "transport"))
      .map((l) => ({
        label: l.label,
        value: aed.format(
          l.kind === "transport"
            ? sum(particulars.filter((x) => x.kind === "transport").map((x) => x.annual))
            : l.annual,
        ),
      })),
    ...tuitionTerms.map((x, i) => ({ label: `Term ${i + 1} fee`, value: aed.format(x) })),
    { label: "Total tuition fee", value: aed.format(tuitionNet) },
    { label: "Total fee", value: aed.format(year) },
    ...discounts
      .filter((d) => d.percent > 0 || d.flat > 0)
      .map((d) => ({
        label: discountLabel(d.name),
        value: `${[d.percent > 0 && `${d.percent}%`, d.flat > 0 && `AED ${aed.format(d.flat)}`].filter(Boolean).join(" + ")} on tuition fee`,
      })),
  ];

  const warnings: FeeWarning[] = [];
  if (tuition.totalPercent > 100) warnings.push("percent_over_100");
  if (tuition.annual - tuition.percentAmount - tuition.flatAmount < 0) warnings.push("discount_exceeds_tuition");

  return {
    year: feeYear,
    lines,
    tuition,
    totals: { oneTime, monthlyPerMonth: monthly, monthlyPerYear: monthlyYear, tuition: tuitionNet, year },
    terms,
    yearly,
    letter,
    warnings,
  };
}
