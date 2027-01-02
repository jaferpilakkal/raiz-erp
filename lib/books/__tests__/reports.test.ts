import { describe, expect, it } from "vitest";
import { balanceSheet, monthColumns, profitAndLoss, trialBalance, vatSummary, type Sum, type VatState } from "../reports"; // prettier-ignore
import { BALANCES, EXPENSES, INCOME, PROFIT, SHEET, TRIAL_TOTAL, VAT, VAT_IN, WITH_VAT } from "./golden";

const RLC = { id: "rlc", name: "Raiz Learning Centre" };
const RZG = { id: "rzg", name: "Raiz Global" };
const TYPE: Record<string, [Sum["type"], string | null]> = {
  "Cash in hand": ["cash", "cash"],
  "Example Bank": ["bank", null],
  POS: ["waiting", "card_waiting"],
  Nomod: ["waiting", "nomod_waiting"],
  Cheques: ["waiting", "cheque_waiting"],
  Unmatched: ["to_check", "to_check"],
  Customers: ["owed_to", "customers"],
  "Advances to people": ["owed_to", "people_owe"],
  "Due from the other institution": ["owed_to", "other_owes"],
  "Deposits paid": ["owed_to", "deposits_paid"],
  "VAT receivable": ["owed_to", "vat_reclaim"],
  "Bills payable": ["owed_by", "bills"],
  "People to repay": ["owed_by", "owe_people"],
  "Deposits held": ["owed_by", "deposits_held"],
  "VAT payable": ["owed_by", "vat_owed"],
  "Opening equity": ["own", "opening"],
};
let sort = 0;
const sum = (name: string, type: Sum["type"], key: string | null, month: string, aed: number, institutionId = RLC.id) =>
  ({ institutionId, name, type, key, sort: sort++, month, fils: Math.round(aed * 100) }) satisfies Sum;
const counts = (type: "income" | "expense", of: Record<string, [number, number]>, sign: 1 | -1) =>
  Object.entries(of).flatMap(([name, [sep, oct]]) => [
    { ...sum(name, type, null, "2027-09", sign * sep), vat: sign * (VAT_IN[name]?.[0] ?? 0) * 100 },
    { ...sum(name, type, null, "2027-10", sign * oct), vat: sign * (VAT_IN[name]?.[1] ?? 0) * 100 },
  ]);
const COUNTS = [...counts("income", INCOME, -1), ...counts("expense", EXPENSES, 1)];
const OURS = [...Object.entries(BALANCES).map(([n, aed]) => sum(n, ...TYPE[n], "2027-10", aed)), ...COUNTS];
const THEIRS = [
  sum("Cash in hand", "cash", "cash", "2027-10", 72_000, RZG.id),
  sum("VAT receivable", "owed_to", "vat_reclaim", "2027-10", 50, RZG.id),
  // in its place in the list of accounts: after Deposits held, before VAT payable
  { ...sum("Due to the other institution", "owed_by", "owe_other", "2027-10", -1_050, RZG.id), sort: OURS.find((s) => s.key === "vat_owed")!.sort - 0.5 }, // prettier-ignore
  sum("VAT payable", "owed_by", "vat_owed", "2027-10", -1_000, RZG.id),
  sum("Bills payable", "owed_by", "bills", "2027-10", -2_000, RZG.id),
  sum("Opening equity", "own", "opening", "2027-09", -51_000, RZG.id),
  sum("Fees", "income", "fees", "2027-10", -17_000, RZG.id),
];
const aed = (fils: (number | null)[]) => fils.map((f) => f && f / 100);
/** Categories as the profit and loss lists them: the largest whole first, equal ones as Settings has them. */
const bySize = (of: Record<string, [number, number]>) =>
  Object.keys(of).sort((a, b) => of[b]![0] + of[b]![1] - (of[a]![0] + of[a]![1]));

describe("the reports (A9), the wireframe's September and October", () => {
  it("profit and loss including VAT, as it opens, with the VAT inside below it", () => {
    const r = profitAndLoss(COUNTS, "2027-09-01", "2027-10-14");
    const rows = new Map(r.rows.map((x) => [x.label, aed(x.fils)]));
    for (const [name, [sep, oct]] of Object.entries({ ...INCOME, ...EXPENSES })) {
      const [a, b] = VAT_IN[name] ?? [0, 0];
      expect(rows.get(name)).toEqual([sep + a, oct + b, sep + a + oct + b]);
    }
    for (const [name, figures] of Object.entries(WITH_VAT)) expect(rows.get(name)).toEqual(figures);
    const marked = r.rows.filter((x) => x.total || x.small).map((x) => [x.group, x.label]);
    expect(marked).toEqual([
      ["Income", "Total income"],
      ["Income", "VAT on income"],
      ["Expenses", "Total expenses"],
      ["Expenses", "VAT on expenses"],
      [undefined, "Net profit"],
    ]);
  });
  it("with only some of the expenses asked for, there is no income and no profit", () => {
    const of = { onlyExpenses: true };
    const labels = (r: typeof of & { withoutVat?: boolean }) =>
      profitAndLoss(COUNTS, "2027-09-01", "2027-10-14", r).rows.map((x) => x.label);
    const withVat = Object.fromEntries(
      Object.entries(EXPENSES).map(([n, [a, b]]) => [n, [a + (VAT_IN[n]?.[0] ?? 0), b + (VAT_IN[n]?.[1] ?? 0)]]),
    ) as Record<string, [number, number]>;
    expect(labels(of)).toEqual([...bySize(withVat), "Total expenses", "VAT on expenses"]);
    expect(labels({ ...of, withoutVat: true })).toEqual([...bySize(EXPENSES), "Total expenses"]);
  });
  it("profit and loss without VAT, by category and month", () => {
    const r = profitAndLoss(COUNTS, "2027-09-01", "2027-10-14", { withoutVat: true });
    expect(r.columns).toEqual(["Sep 2027", "1 to 14 Oct 2027", "Total"]);
    const rows = new Map(r.rows.map((x) => [x.label, aed(x.fils)]));
    for (const [name, [sep, oct]] of Object.entries({ ...INCOME, ...EXPENSES }))
      expect(rows.get(name)).toEqual([sep, oct, sep + oct]);
    expect(rows.get("Total income")).toEqual([141_200, 77_000, 218_200]);
    expect(rows.get("Total expenses")).toEqual([73_962.5, 11_966, 85_928.5]);
    expect(rows.get("Net profit")).toEqual(PROFIT);
    expect(r.rows.map((x) => x.label)).toEqual([
      ...bySize(INCOME),
      "Total income",
      ...bySize(EXPENSES),
      "Total expenses",
      "Net profit",
    ]);
  });
  it("lists the categories by amount, the largest first, equal ones as Settings has them", () => {
    const some = [
      sum("Books", "expense", null, "2027-09", 10),
      sum("Rent", "expense", null, "2027-09", 90),
      sum("Water", "expense", null, "2027-09", 10),
      sum("Salary", "expense", null, "2027-10", 500),
    ];
    const rows = profitAndLoss(some, "2027-09-01", "2027-10-14").rows.filter((x) => x.group === "Expenses" && !x.total && !x.small); // prettier-ignore
    expect(rows.map((x) => x.label)).toEqual(["Salary", "Rent", "Books", "Water"]);
  });
  it("the balance sheet has petty cash before the bank", () => {
    const some = [
      sum("Main bank account", "bank", null, "2027-09", 10),
      sum("Petty cash box", "petty_cash", null, "2027-09", 5),
      sum("Cash in hand", "cash", "cash", "2027-09", 1),
    ];
    const labels = balanceSheet(some, "2027-09-30", [RLC]).rows.map((x) => x.label);
    expect(labels.slice(0, 3)).toEqual(["Cash in hand", "Petty cash box", "Main bank account"]);
  });
  it("below zero what is left is a loss, by the whole of the time", () => {
    const some = [sum("Fees", "income", "fees", "2027-09", -100), sum("Rent", "expense", null, "2027-10", 17_000)];
    const last = profitAndLoss(some, "2027-09-01", "2027-10-14").rows.at(-1)!;
    expect([last.label, aed(last.fils)]).toEqual(["Net loss", [100, -17_000, -16_900]]);
  });
  it("one month has no second column for its total, and a category with nothing in it is left out", () => {
    const r = profitAndLoss(COUNTS.filter((s) => s.month === "2027-09"), "2027-09-01", "2027-09-30"); // prettier-ignore
    expect(r.columns).toEqual(["Sep 2027"]);
    expect(r.rows.map((x) => x.label)).not.toContain("Car Fuel");
  });

  it("the trial balance comes to the same on both sides", () => {
    const r = trialBalance(OURS, "2027-10-14", [RLC]);
    expect(aed(r.rows.at(-1)!.fils)).toEqual([TRIAL_TOTAL, TRIAL_TOTAL]);
    expect(r.rows.find((x) => x.label === "VAT payable")!.fils).toEqual([null, 12_735_00]);
    expect(r.rows.map((x) => x.label)).not.toContain("Retained earnings");
  });
  it("from 1 April the profit of the year before is kept, with nothing posted", () => {
    const r = trialBalance(OURS, "2028-04-01", [RLC]);
    const labels = r.rows.map((x) => x.label);
    expect(labels.slice(-3)).toEqual(["Opening equity", "Retained earnings", "Total"]);
    expect(aed(r.rows.at(-2)!.fils)).toEqual([null, 132_271.5]);
    expect(r.rows.at(-1)!.fils[0]).toBe(r.rows.at(-1)!.fils[1]);
    const sheet = balanceSheet(OURS, "2028-04-01", [RLC]);
    expect(sheet.rows.slice(-5).map((x) => [x.label, ...aed(x.fils)])).toEqual([
      ["Opening equity", 101_350],
      ["Retained earnings", 132_271.5],
      ["Net profit, 2028–2029", 0],
      ["Total equity", 233_621.5],
      ["Total liabilities and equity", 251_622.5],
    ]);
    expect(profitAndLoss(OURS, "2028-03-01", "2028-04-01").columns).toEqual(["Mar 2028", "1 Apr 2028", "Total"]);
  });

  it("each institution's profit is kept from its own financial year on (A11)", () => {
    const both = (yearMonth: number) => [RLC, { ...RZG, yearMonth }]; // ours from April
    const kept = (yearMonth: number, on: string) =>
      aed(
        balanceSheet([...OURS, ...THEIRS], on, both(yearMonth)).rows.find((x) => x.label === "Retained earnings")
          ?.fils ?? [],
      );
    expect(kept(1, "2027-12-31")).toEqual([]);
    expect(kept(1, "2028-01-01")).toEqual([0, 17_000, null, 17_000]);
    expect(kept(1, "2028-04-01")).toEqual([132_271.5, 17_000, null, 149_271.5]);
    expect(kept(4, "2028-01-01")).toEqual([]);
    const years = (yearMonth: number) =>
      balanceSheet([...OURS, ...THEIRS], "2028-01-01", both(yearMonth)).rows.findLast((x) => x.label.startsWith("Net "))!.label; // prettier-ignore
    expect([years(4), years(1)]).toEqual(["Net profit, 2027–2028", "Net profit"]); // no one name for two years
    const trial = trialBalance([...OURS, ...THEIRS], "2028-01-01", both(1)).rows;
    expect(aed(trial.find((x) => x.label === "Retained earnings")!.fils)).toEqual([null, 17_000]);
    expect(trial.at(-1)!.fils[0]).toBe(trial.at(-1)!.fils[1]);
  });

  it("the balance sheet, both institutions without what they owe each other", () => {
    const r = balanceSheet([...OURS, ...THEIRS], "2027-10-14", [RLC, RZG]);
    expect(r.columns).toEqual(["Raiz Learning Centre", "Raiz Global", "Owed to each other", "Together"]);
    expect(r.rows.map((x) => [x.label, aed(x.fils)])).toEqual(SHEET);
    expect([...new Set(r.rows.map((x) => x.group))]).toEqual(["Cash and bank", "Pending settlement", "Receivables", undefined, "Liabilities", "Equity"]); // prettier-ignore
    const own = balanceSheet(OURS, "2027-10-14", [RLC]).rows.map((x) => [x.label, aed(x.fils)[0]]);
    expect(own).toEqual(SHEET.flatMap(([name, f]) => (f[0] ? [[name, f[0]]] : [])));
  });
  it("together, the trial balance leaves the two accounts out, and one half alone stays", () => {
    const names = (sums: Sum[]) => trialBalance(sums, "2027-10-14", [RLC, RZG]).rows.map((x) => x.label);
    expect(names([...OURS, ...THEIRS]).filter((n) => n.includes("other institution"))).toEqual([]);
    expect(names(OURS)).toContain("Due from the other institution");
  });

  it("the VAT of each month", () => {
    const vat = [
      sum("VAT payable", "owed_by", "vat_owed", "2027-09", -7_010),
      sum("VAT payable", "owed_by", "vat_owed", "2027-10", -3_825),
      sum("VAT receivable", "owed_to", "vat_reclaim", "2027-09", 221),
      sum("VAT receivable", "owed_to", "vat_reclaim", "2027-10", 84),
    ];
    const rows = vatSummary(vat, "2027-09-01", "2027-10-14", [], [RLC]).rows;
    expect(rows.slice(0, 3).map((x) => aed(x.fils))).toEqual(VAT);
    expect(rows[3]).toEqual({ label: "Settled", fils: [], text: ["month open", "month open"] });
  });

  it("which months are settled, by which entry, and whose when the institutions differ", () => {
    const closed = (of: { id: string }, month: string, kind: VatState["kind"] = null, on: string | null = null) => ({ institutionId: of.id, month, kind, on }); // prettier-ignore
    const states = [
      closed(RLC, "2027-09", "vat_paid", "2027-10-14"),
      closed(RLC, "2027-10"),
      closed(RZG, "2027-10"),
      closed(RZG, "2027-11", "vat_refunded", "2027-12-02"),
    ];
    const settled = (of: { id: string; name: string; goLive?: string }[]) =>
      vatSummary([], "2027-09-01", "2027-11-30", states, of).rows.at(-1)!.text;
    expect(settled([RLC])).toEqual(["VAT paid 14 Oct 2027", "not yet", "month open"]);
    // Raiz Global's books start in October: September is Raiz Learning Centre's alone
    expect(settled([RLC, { ...RZG, goLive: "2027-10-01" }])).toEqual([
      "VAT paid 14 Oct 2027",
      "not yet",
      "Raiz Learning Centre: month open, Raiz Global: VAT refund received 2 Dec 2027",
    ]);
  });

  it("VAT paid to the government is an expense and a refund income, and without VAT only the difference (E2, E3)", () => {
    const difference = (settled: Sum["settled"], month: string, aed: number, moved: number): Sum => ({
      ...sum("VAT difference", "expense", "vat_difference", month, aed),
      vat: Math.round((moved - aed) * 100),
      settled,
    });
    const sums = [
      ...COUNTS,
      difference("vat_paid", "2027-10", 11, 8_300), // paid 8,300.00 where the books said 8,289.00
      difference("vat_refunded", "2027-10", 2, -48), // received 48.00 where they said 50.00
    ];
    const read = (withoutVat: boolean) =>
      new Map(profitAndLoss(sums, "2027-09-01", "2027-10-14", { withoutVat }).rows.map((x) => [x.label, aed(x.fils)]));
    const [plus, plain] = [read(false), read(true)];
    expect(plus.get("VAT paid to the government")).toEqual([0, 8_300, 8_300]);
    expect(plus.get("VAT refund")).toEqual([0, 48, 48]);
    expect(plus.has("VAT difference")).toBe(false);
    expect(plus.get("Net profit")![1]).toBe(WITH_VAT["Net profit"]![1] - 8_300 + 48);
    expect(plain.get("VAT difference")).toEqual([0, 13, 13]);
    expect([...plain.keys()].filter((k) => k.startsWith("VAT "))).toEqual(["VAT difference"]);
    expect(plain.get("Net profit")![1]).toBe(PROFIT[1]! - 13);
    // the two figures stay apart by the VAT inside them
    const [income, expenses] = ["VAT on income", "VAT on expenses"].map((k) => plus.get(k)![1]!);
    expect(plus.get("Net profit")![1]! - plain.get("Net profit")![1]!).toBeCloseTo(income! - expenses!, 2);
  });
  it("a part of a month is named by its days", () => {
    expect(monthColumns("2027-09-28", "2027-11-30").map((m) => m.label)).toEqual([
      "28 to 30 Sep 2027",
      "Oct 2027",
      "Nov 2027",
    ]);
  });
});
