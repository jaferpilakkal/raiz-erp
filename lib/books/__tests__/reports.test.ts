import { describe, expect, it } from "vitest";
import { balanceSheet, monthColumns, profitAndLoss, trialBalance, vatSummary, type Sum, type VatState } from "../reports"; // prettier-ignore
import { BALANCES, EXPENSES, INCOME, PROFIT, SHEET, TRIAL_TOTAL, VAT, VAT_IN, WITH_VAT } from "./golden";

const RLC = { id: "rlc", name: "Raiz Learning Centre" };
const RZG = { id: "rzg", name: "Raiz Global" };
const TYPE: Record<string, [Sum["type"], string | null]> = {
  "Cash in hand": ["cash", "cash"],
  "Example Bank": ["bank", null],
  "Card waiting": ["waiting", "card_waiting"],
  "Nomod waiting": ["waiting", "nomod_waiting"],
  "Cheques waiting": ["waiting", "cheque_waiting"],
  "To check": ["to_check", "to_check"],
  "Owed by customers": ["owed_to", "customers"],
  "Owed by people": ["owed_to", "people_owe"],
  "Owed by the other institution": ["owed_to", "other_owes"],
  "Deposits paid": ["owed_to", "deposits_paid"],
  "VAT to reclaim": ["owed_to", "vat_reclaim"],
  "Bills owed": ["owed_by", "bills"],
  "Owed to people": ["owed_by", "owe_people"],
  "Deposits held": ["owed_by", "deposits_held"],
  "VAT owed": ["owed_by", "vat_owed"],
  "Opening balances": ["own", "opening"],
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
  sum("VAT to reclaim", "owed_to", "vat_reclaim", "2027-10", 50, RZG.id),
  sum("Owed to the other institution", "owed_by", "owe_other", "2027-10", -1_050, RZG.id),
  sum("Bills owed", "owed_by", "bills", "2027-10", -3_000, RZG.id),
  sum("Opening balances", "own", "opening", "2027-09", -51_000, RZG.id),
  sum("Fees", "income", "fees", "2027-10", -17_000, RZG.id),
];
const aed = (fils: (number | null)[]) => fils.map((f) => f && f / 100);

describe("the reports (A9), the wireframe's September and October", () => {
  it("profit and loss including VAT, as it opens, with the VAT inside below it", () => {
    const r = profitAndLoss(COUNTS, "2027-09-01", "2027-10-14");
    const rows = new Map(r.rows.map((x) => [x.label, aed(x.fils)]));
    for (const [name, [sep, oct]] of Object.entries({ ...INCOME, ...EXPENSES })) {
      const [a, b] = VAT_IN[name] ?? [0, 0];
      expect(rows.get(name)).toEqual([sep + a, oct + b, sep + a + oct + b]);
    }
    for (const [name, figures] of Object.entries(WITH_VAT)) expect(rows.get(name)).toEqual(figures);
    expect(r.rows.slice(-3).map((x) => x.label)).toEqual(["Profit", "VAT inside income", "VAT inside expenses"]);
  });
  it("with only some of the expenses asked for, there is no income and no profit", () => {
    const of = { onlyExpenses: true };
    const labels = (r: typeof of & { withoutVat?: boolean }) =>
      profitAndLoss(COUNTS, "2027-09-01", "2027-10-14", r).rows.map((x) => x.label);
    expect(labels(of)).toEqual([...Object.keys(EXPENSES), "Expenses", "VAT inside expenses"]);
    expect(labels({ ...of, withoutVat: true })).toEqual([...Object.keys(EXPENSES), "Expenses"]);
  });
  it("profit and loss without VAT, by category and month", () => {
    const r = profitAndLoss(COUNTS, "2027-09-01", "2027-10-14", { withoutVat: true });
    expect(r.columns).toEqual(["Sep 2027", "1 to 14 Oct 2027", "Total"]);
    const rows = new Map(r.rows.map((x) => [x.label, aed(x.fils)]));
    for (const [name, [sep, oct]] of Object.entries({ ...INCOME, ...EXPENSES }))
      expect(rows.get(name)).toEqual([sep, oct, sep + oct]);
    expect(rows.get("Income")).toEqual([141_200, 77_000, 218_200]);
    expect(rows.get("Expenses")).toEqual([73_962.5, 11_966, 85_928.5]);
    expect(rows.get("Profit")).toEqual(PROFIT);
    expect(r.rows.at(-1)!.label).toBe("Profit");
  });
  it("one month has no second column for its total, and a category with nothing in it is left out", () => {
    const r = profitAndLoss(COUNTS.filter((s) => s.month === "2027-09"), "2027-09-01", "2027-09-30"); // prettier-ignore
    expect(r.columns).toEqual(["Sep 2027"]);
    expect(r.rows.map((x) => x.label)).not.toContain("Car Fuel");
  });

  it("the trial balance comes to the same on both sides", () => {
    const r = trialBalance(OURS, "2027-10-14", [RLC]);
    expect(aed(r.rows.at(-1)!.fils)).toEqual([TRIAL_TOTAL, TRIAL_TOTAL]);
    expect(r.rows.find((x) => x.label === "VAT owed")!.fils).toEqual([null, 12_735_00]);
    expect(r.rows.map((x) => x.label)).not.toContain("Profit kept from earlier years");
  });
  it("from 1 April the profit of the year before is kept, with nothing posted", () => {
    const r = trialBalance(OURS, "2028-04-01", [RLC]);
    const labels = r.rows.map((x) => x.label);
    expect(labels.slice(-3)).toEqual(["Opening balances", "Profit kept from earlier years", "Total"]);
    expect(aed(r.rows.at(-2)!.fils)).toEqual([null, 132_271.5]);
    expect(r.rows.at(-1)!.fils[0]).toBe(r.rows.at(-1)!.fils[1]);
    const sheet = balanceSheet(OURS, "2028-04-01", [RLC]);
    expect(sheet.rows.slice(-3).map((x) => [x.label, ...aed(x.fils)])).toEqual([
      ["Profit kept from earlier years", 132_271.5],
      ["Profit this year", 0],
      ["What it owes and its own money", 251_622.5],
    ]);
    expect(profitAndLoss(OURS, "2028-03-01", "2028-04-01").columns).toEqual(["Mar 2028", "1 Apr 2028", "Total"]);
  });

  it("each institution's profit is kept from its own financial year on (A11)", () => {
    const both = (yearMonth: number) => [RLC, { ...RZG, yearMonth }]; // ours from April
    const kept = (yearMonth: number, on: string) =>
      aed(
        balanceSheet([...OURS, ...THEIRS], on, both(yearMonth)).rows.find(
          (x) => x.label === "Profit kept from earlier years",
        )?.fils ?? [],
      );
    expect(kept(1, "2027-12-31")).toEqual([]);
    expect(kept(1, "2028-01-01")).toEqual([0, 17_000, null, 17_000]);
    expect(kept(1, "2028-04-01")).toEqual([132_271.5, 17_000, null, 149_271.5]);
    expect(kept(4, "2028-01-01")).toEqual([]);
    const trial = trialBalance([...OURS, ...THEIRS], "2028-01-01", both(1)).rows;
    expect(aed(trial.find((x) => x.label === "Profit kept from earlier years")!.fils)).toEqual([null, 17_000]);
    expect(trial.at(-1)!.fils[0]).toBe(trial.at(-1)!.fils[1]);
  });

  it("the balance sheet, both institutions without what they owe each other", () => {
    const r = balanceSheet([...OURS, ...THEIRS], "2027-10-14", [RLC, RZG]);
    expect(r.columns).toEqual(["Raiz Learning Centre", "Raiz Global", "Owed to each other", "Together"]);
    expect(r.rows.map((x) => [x.label, aed(x.fils)])).toEqual(SHEET);
    expect(balanceSheet(OURS, "2027-10-14", [RLC]).rows.map((x) => aed(x.fils)[0])).toEqual(SHEET.map(([, f]) => f[0]));
  });
  it("together, the trial balance leaves the two accounts out, and one half alone stays", () => {
    const names = (sums: Sum[]) => trialBalance(sums, "2027-10-14", [RLC, RZG]).rows.map((x) => x.label);
    expect(names([...OURS, ...THEIRS]).filter((n) => n.includes("other institution"))).toEqual([]);
    expect(names(OURS)).toContain("Owed by the other institution");
  });

  it("the VAT of each month", () => {
    const vat = [
      sum("VAT owed", "owed_by", "vat_owed", "2027-09", -7_010),
      sum("VAT owed", "owed_by", "vat_owed", "2027-10", -3_825),
      sum("VAT to reclaim", "owed_to", "vat_reclaim", "2027-09", 221),
      sum("VAT to reclaim", "owed_to", "vat_reclaim", "2027-10", 84),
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
    expect(plus.get("Profit")![1]).toBe(WITH_VAT.Profit![1] - 8_300 + 48);
    expect(plain.get("VAT difference")).toEqual([0, 13, 13]);
    expect([...plain.keys()].filter((k) => k.startsWith("VAT "))).toEqual(["VAT difference"]);
    expect(plain.get("Profit")![1]).toBe(PROFIT[1]! - 13);
    // the two figures stay apart by the VAT inside them
    const [income, expenses] = ["VAT inside income", "VAT inside expenses"].map((k) => plus.get(k)![1]!);
    expect(plus.get("Profit")![1]! - plain.get("Profit")![1]!).toBeCloseTo(income! - expenses!, 2);
  });
  it("a part of a month is named by its days", () => {
    expect(monthColumns("2027-09-28", "2027-11-30").map((m) => m.label)).toEqual([
      "28 to 30 Sep 2027",
      "Oct 2027",
      "Nov 2027",
    ]);
  });
});
