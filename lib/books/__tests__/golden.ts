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
/** Including VAT: the totals with the VAT inside each, and what is left. */
export const WITH_VAT: Record<string, [number, number, number]> = {
  "Total income": [148_260, 80_850, 229_110],
  "Total expenses": [74_233.5, 12_075, 86_308.5],
  "Net profit": [74_026.5, 68_775, 142_801.5],
  "VAT on income": [7_060, 3_850, 10_910],
  "VAT on expenses": [271, 109, 380],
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
  ["Cash in hand", [15_913, 72_000, null, 87_913]],
  ["Example Bank", [200_689.5, 0, null, 200_689.5]],
  ["Total cash and bank", [216_602.5, 72_000, null, 288_602.5]],
  ["POS", [6_825, 0, null, 6_825]],
  ["Nomod", [10_500, 0, null, 10_500]],
  ["Cheques", [2_100, 0, null, 2_100]],
  ["Total pending settlement", [19_425, 0, null, 19_425]],
  ["Customers", [840, 0, null, 840]],
  ["Advances to people", [1_000, 0, null, 1_000]],
  ["Due from the other institution", [1_050, 0, -1_050, 0]],
  ["Deposits paid", [12_000, 0, null, 12_000]],
  ["VAT receivable", [705, 50, null, 755]],
  ["Total receivables", [15_595, 50, -1_050, 14_595]],
  ["Total assets", [251_622.5, 72_050, -1_050, 322_622.5]],
  ["Unmatched", [315, 0, null, 315]],
  ["Bills payable", [2_751, 2_000, null, 4_751]],
  ["People to repay", [200, 0, null, 200]],
  ["Deposits held", [2_000, 0, null, 2_000]],
  ["Due to the other institution", [0, 1_050, -1_050, 0]],
  ["VAT payable", [12_735, 1_000, null, 13_735]],
  ["Total liabilities", [18_001, 4_050, -1_050, 21_001]],
  ["Opening equity", [101_350, 51_000, null, 152_350]],
  ["Net profit, 2027–2028", [132_271.5, 17_000, null, 149_271.5]],
  ["Total equity", [233_621.5, 68_000, null, 301_621.5]],
  ["Total liabilities and equity", [251_622.5, 72_050, -1_050, 322_622.5]],
];

/**
 * The dashboard (A1) on 14 October 2027 by payment date, the VAT in it: each month's income and expenses. Against the
 * profit and loss above, September has August's salaries (58,000) and the opening list's bill (3,150) in it, and neither
 * its own salaries (58,000, paid on 1 October) nor the bill not paid yet (2,310); October has September's salaries, and
 * neither Bill 2291 (441), nor what Sara paid (200), nor the hall hire to collect (840).
 */
export const MONTHS = [
  ["2027-09", 148_260, 75_073.5],
  ["2027-10", 80_010, 69_434],
];
/** Tasks: what waits for somebody, when, and whether it is late. An advance to pay out comes with HR. */
export const TASKS = [
  ["Nomod settlement", "6,300.00", "5 Oct 2027", true],
  ["Day close", "13 Oct 2027", "Today", false],
  ["Salary advance", "Omar Example, 800.00", "Today", false],
  ["Bill payment", "Example Bus Company, 2,310.00", "15 Oct 2027", false],
  ["Bill payment", "Example Stationers, 441.00", "20 Oct 2027", false],
  ["Unmatched", "1 item, 315.00", "", false],
  ["Salary advance", "Ahmed Example, 500.00", "10 Sep 2027", false],
  ["Bank reconciliation", "Example Bank", "Sep 2027", false],
  ["Month close", "Sep 2027", "", false],
];
/** Other receivables and Payables, by name: what is open, without the cash people hold, which is in the sheet's Cash. */
export const RECEIVABLES = [
  ["Ahmed Example", 500],
  ["Community Club Example", 840],
  ["DEWA", 2_000],
  ["Example Landlord", 10_000],
  ["Raiz Global", 1_050],
];
export const PAYABLES = [
  ["Example Bus Company", 2_310],
  ["Example Canteen Services", 2_000],
  ["Example Stationers", 441],
  ["Sara Example", 200],
];
