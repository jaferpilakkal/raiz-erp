// A salary slip (H8): what one finalized line prints. The facts are fixed at Finalize, inside the line itself, so a new
// job title, bank or name later never reaches a slip already made.
import { filsInWords, formatDate, formatFils, formatMonth } from "@/lib/format";
import type { Item } from "@/lib/payroll";

/** slip-v2: the owner's payslip layout on the letterhead, 15 Dec 2026 (earnings beside deductions, net pay in words). */
export const SLIP_TEMPLATE = "slip-v2";
/** Every template a stored slip may carry; each prints in the current layout, as the letters do (slip-v1: no letterhead,
 * department or worked days in its snapshot). */
export const SLIP_TEMPLATES = ["slip-v1", SLIP_TEMPLATE];

export type SlipSnapshot = {
  template: string;
  /** Storage paths; a letterhead replaces the printed name and logo. */
  institution: { name: string; logo: string | null; letterhead?: string | null };
  month: string;
  name: string;
  jobTitle: string;
  department?: string;
  joined: string;
  /** Days worked of 30: employed less unpaid leave. */
  days?: number;
  bank: string;
  iban: string;
  /** Null: paid by hand, left out of the bank's file. */
  ministryNo: string | null;
  items: Item[];
};
export type SlipLine = { snapshot: SlipSnapshot; pay: number; net: number; carried: number };
export type SlipRow = { label: string; note: string | null; value: string };

/** An arrear's short reason, as payroll slips print it (the owner, 15 Dec 2026): the month or day it corrects. */
const arrearNote = (what: string) =>
  what.startsWith("Salary of ")
    ? `Salary correction, ${what.slice(10)}`
    : what.startsWith("Leave of ")
      ? `Leave correction, ${what.slice(9)}`
      : what === "Left over from the month before"
        ? "Balance from last month"
        : what; // one HR added: its own words

/** The slip's own words (the owner's, 15 Dec 2026): earnings and gross pay, deductions, and the net pay. */
export function slipOf({ snapshot: s, net, carried }: SlipLine) {
  const label = (i: Item) =>
    i.column === "allowances" && !/allowance$/i.test(i.what) // the short list says "Housing"; the slip spells it out
      ? { label: `${i.what} allowance`, note: i.how ?? null }
      : i.column === "bonus" || i.column === "deduction"
        ? { label: i.column === "bonus" ? "Bonus" : "Deduction", note: i.what }
        : i.column === "arrears"
          ? { label: "Arrears", note: arrearNote(i.what) }
          : { label: i.what, note: i.how ?? null };
  const row = (i: Item): SlipRow => ({ ...label(i), value: formatFils(Math.abs(i.fils)) });
  const earned = s.items.filter((i) => i.fils > 0);
  const taken = s.items.filter((i) => i.fils < 0);
  // a pay below 0 comes off next month: on this slip it is made up to 0, so the columns still add up to the net pay
  const over = carried < 0 ? [{ label: "Carried to next month", note: "the deductions came to more", value: formatFils(-carried) }] : []; // prettier-ignore
  const add = (list: Item[]) => list.reduce((n, i) => n + Math.abs(i.fils), 0);
  return {
    title: "PAYSLIP",
    left: [
      ["Date of joining", formatDate(s.joined)],
      ["Pay period", formatMonth(s.month)],
      ...(s.days === undefined ? [] : [["Worked days", String(s.days)]]),
    ] as [string, string][],
    right: [
      ["Employee name", s.name],
      ["Designation", s.jobTitle],
      ...(s.department === undefined ? [] : [["Department", s.department]]),
    ] as [string, string][],
    earnings: [...earned.map(row), ...over],
    deductions: taken.map(row),
    gross: formatFils(add(earned) - Math.min(0, carried)),
    totalDeductions: formatFils(add(taken)),
    net: formatFils(net),
    words: filsInWords(net),
  };
}

/** "Salary-slip-Omar-Example-2027-10.pdf"; all of a month together without a name. */
export const slipFileName = (slips: SlipLine[]) =>
  [slips.length === 1 ? `Salary slip ${slips[0].snapshot.name}` : "Salary slips", slips[0].snapshot.month]
    .join(" ")
    .replace(/[^A-Za-z0-9-]+/g, "-") + ".pdf";
