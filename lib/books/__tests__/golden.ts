// The wireframe's September and October 2027 of Raiz Learning Centre (docs/wireframes/raiz-accounts-wireframe.html v1.1,
// A9), in AED: the contract of the reports (plan M17, decision 15). The unit tests read it, and so does the fictional
// month posted through the real workflows.

/** By account: September, 1 to 14 October. */
export const INCOME: Record<string, [number, number]> = {
  Fees: [140_000, 76_200],
  Others: [1_200, 800],
};
export const EXPENSES: Record<string, [number, number]> = {
  Salary: [58_000, 0],
  Rent: [9_500, 9_500],
  "Student Transportation": [2_200, 0],
  "Office Items": [860, 620],
  "Utilities - Water & Electricity": [1_240, 0],
  Refund: [1_000, 500],
  Refreshments: [120, 80],
  "Car Fuel": [0, 180],
  "Utilities - Printer": [0, 960],
  "POS & Nomod charges": [997.5, 126],
  "Bank charges": [25, 0],
  "Cash over/short": [20, 0],
};
export const PROFIT = [67_237.5, 65_034, 132_271.5];
/** The VAT inside each (v1.2, A9): the figures above are Without VAT, these added to them Including VAT. */
export const VAT_IN: Record<string, [number, number]> = {
  Fees: [7_000, 3_810],
  Others: [60, 40],
  "Student Transportation": [110, 0],
  "Office Items": [43, 21],
  "Utilities - Water & Electricity": [62, 0],
  Refund: [50, 25],
  Refreshments: [6, 4],
  "Car Fuel": [0, 9],
  "Utilities - Printer": [0, 50],
};
/** Including VAT: the totals, then the two rows below the profit. */
export const WITH_VAT: Record<string, [number, number, number]> = {
  Income: [148_260, 80_850, 229_110],
  Expenses: [74_233.5, 12_075, 86_308.5],
  Profit: [74_026.5, 68_775, 142_801.5],
  "VAT inside income": [7_060, 3_850, 10_910],
  "VAT inside expenses": [271, 109, 380],
};

/** The trial balance on 14 October 2027 without the income and expenses: more than zero is a debit. */
export const BALANCES: Record<string, number> = {
  "Cash in hand": 15_913,
  "Example Bank": 200_689.5,
  POS: 6_825,
  Nomod: 10_500,
  Cheques: 2_100,
  Unmatched: -315,
  Customers: 840,
  "Advances to people": 1_000,
  "Due from the other institution": 1_050,
  "Deposits paid": 12_000,
  "VAT receivable": 705,
  "Bills payable": -2_751,
  "People to repay": -200,
  "Deposits held": -2_000,
  "VAT payable": -12_735,
  "Opening equity": -101_350,
};
export const TRIAL_TOTAL = 337_551;

/** VAT owed, to reclaim and the difference: September, 1 to 14 October. */
export const VAT = [
  [7_010, 3_825],
  [221, 84],
  [6_789, 3_741],
];

/** The balance sheet's rows: Raiz Learning Centre, Raiz Global, owed to each other, together. */
export const SHEET: [string, (number | null)[]][] = [
  ["Money: cash and bank", [216_602.5, 72_000, null, 288_602.5]],
  ["Money on its way", [19_425, 0, null, 19_425]],
  ["Owed to the school, with VAT to reclaim", [15_595, 50, -1_050, 14_595]],
  ["What the school has", [251_622.5, 72_050, -1_050, 322_622.5]],
  ["Owed by the school, with VAT and To check", [18_001, 4_050, -1_050, 21_001]],
  ["Opening balances", [101_350, 51_000, null, 152_350]],
  ["Profit this year", [132_271.5, 17_000, null, 149_271.5]],
  ["What it owes and its own money", [251_622.5, 72_050, -1_050, 322_622.5]],
];

/**
 * The dashboard (A1) on 14 October 2027 by payment date: income, expenses, what is left; Including VAT. Against the
 * profit and loss above, September has August's salaries (58,000) and the opening list's bill (3,150) in it, and neither
 * its own salaries (58,000, paid on 1 October) nor the bill not paid yet (2,310); October has September's salaries, and
 * neither Bill 2291 (441), nor what Sara paid (200), nor the hall hire to collect (840).
 */
export const RESULTS_WITH_VAT = {
  today: [1_260, 1_010, 250],
  month: [80_010, 69_434, 10_576],
  year: [228_270, 144_507.5, 83_762.5],
  months: [
    ["2027-09", 148_260, 75_073.5],
    ["2027-10", 80_010, 69_434],
  ],
};
/** The same Without VAT. */
export const RESULTS = {
  today: [1_200, 960, 240],
  month: [76_200, 69_346, 6_854],
  year: [217_400, 144_258.5, 73_141.5],
  months: [
    ["2027-09", 141_200, 74_912.5],
    ["2027-10", 76_200, 69_346],
  ],
};
/** What waits for somebody. An advance to pay out comes with HR; the bank's September is not matched here. */
export const NEEDS_ACTION = [
  ["Late", "Nomod for 9 days: 6,300.00"],
  ["Today", "13 Oct 2027 is not closed"],
  ["Today", "Salary advance to pay out: Omar Example, 800.00"],
  ["Tomorrow", "Bill due 15 Oct 2027: Example Bus Company, 2,310.00"],
  ["6 days", "Bill due 20 Oct 2027: Example Stationers, 441.00"],
  ["Open", "1 item in To check: 315.00 not explained"],
  ["34 days", "Ahmed Example owes 500.00"],
  ["Open", "Example Bank is not matched for Sep 2027"],
  ["Open", "Sep 2027 is not closed"],
];
export const ON_ITS_WAY = [
  ["POS", 6_825, 3, false],
  ["Nomod", 10_500, 9, true],
  ["Cheques", 2_100, 7, false],
];
export const OWED_TO = { "Raiz Global": 1_050, People: 1_000, Customers: 840, "Deposits paid": 12_000 };
export const OWED_BY = { Suppliers: 2_751, "Deposits held": 2_000, People: 200 };
