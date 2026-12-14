// A salary slip (H8): what one finalized line prints. The facts are fixed at Finalize, inside the line itself, so a new
// job title, bank or name later never reaches a slip already made.
import { formatDate, formatFils, formatIban, formatMonth } from "@/lib/format";
import type { Item } from "@/lib/payroll";

export const SLIP_TEMPLATE = "slip-v1";

export type SlipSnapshot = {
  template: string;
  institution: { name: string; logo: string | null };
  month: string;
  name: string;
  jobTitle: string;
  joined: string;
  bank: string;
  iban: string;
  /** Null: paid by hand, left out of the bank's file. */
  ministryNo: string | null;
  items: Item[];
};
export type SlipLine = { snapshot: SlipSnapshot; pay: number; net: number; carried: number };

const signed = (fils: number) => (fils < 0 ? `−${formatFils(-fils)}` : formatFils(fils));

/** The slip's own words: the pay with everything in it, what is taken off it, and what is received. */
export function slipOf({ snapshot: s, pay, net, carried }: SlipLine) {
  // the short list says "Housing"; the slip spells it out
  const name = (i: Item) => (i.column === "allowances" && !/allowance$/i.test(i.what) ? `${i.what} allowance` : i.what);
  const line = (i: Item) => ({ label: name(i), note: i.how ?? null, value: signed(i.fils) });
  const iban = formatIban(s.iban).split(" ");
  return {
    title: "SALARY SLIP",
    month: formatMonth(s.month),
    facts: [
      ["Name", s.name],
      ["Job title", s.jobTitle],
      ["Joined", formatDate(s.joined)],
      ["Paid to", s.ministryNo ? `${iban[0]} … ${s.iban.slice(-4)}` : "by hand"],
    ] as [string, string][],
    pay: [
      ...s.items.filter((i) => i.column !== "advance").map(line),
      ...(carried < 0
        ? [{ label: "More than the pay: comes off next month", note: null, value: signed(-carried) }]
        : []),
    ],
    total: signed(pay),
    off: s.items.filter((i) => i.column === "advance").map(line),
    net: signed(net),
  };
}

/** "Salary-slip-Omar-Example-2027-10.pdf"; all of a month together without a name. */
export const slipFileName = (slips: SlipLine[]) =>
  [slips.length === 1 ? `Salary slip ${slips[0].snapshot.name}` : "Salary slips", slips[0].snapshot.month]
    .join(" ")
    .replace(/[^A-Za-z0-9-]+/g, "-") + ".pdf";
