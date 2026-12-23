// The receipt's snapshot (ADR-008, plan M12 decision 9, wireframe F4). Pure: facts in, the formatted page out. The
// builder IS the list of printed details; the stored snapshot never changes (ADR-026), so a later fee change cannot
// reach a receipt already issued.
import type { FeePlan } from "@/lib/fees";
import { bitsOf, isDue, monthFigures, monthName, termStart, type FeeYear, type Term } from "@/lib/fees/terms";
import { dirhamsInWords, formatAed, formatDate, formatFils, printedPhone } from "@/lib/format";

export const RECEIPT_TEMPLATE = "receipt-v2"; // the documents' frame (plan doc-redesign), 1 Dec 2026
/**
 * The ids a receipt may carry. receipt-v1 is on test receipts only (production holds test data, wiped before go-live)
 * and prints in the current layout.
 * shortcut: receipt-v1 renders as receipt-v2 until the go-live wipe (runbook B11); from then on a layout change keeps
 * its old renderer, as money documents never change (ADR-026).
 */
export const RECEIPT_TEMPLATES = ["receipt-v1", RECEIPT_TEMPLATE];

export type Text = string | null;
export type PaymentMode = "pos" | "cash" | "nomod" | "account_transfer" | "other" | "cheque";
export const MODE: Record<PaymentMode, string> = {
  pos: "POS",
  cash: "Cash",
  nomod: "Nomod",
  account_transfer: "Account transfer",
  cheque: "Cheque",
  other: "Other",
};
/** Who "took" a payment made online: every list that names a taker says this (stage 4, decision 13). */
export const ONLINE_TAKER = "Payment link";
/** What a payment can be taken by, as a form's choices; a cheque only once the institution's books have started (M17). */
export const modesFor = (cheques: boolean) => Object.entries(MODE).filter(([m]) => cheques || m !== "cheque");
/** Money is never paid back by cheque. */
export const REFUND_MODES = modesFor(false);

export type ReceiptFacts = {
  institution: {
    name: string;
    address: Text;
    phone: Text;
    trn: Text;
    logoPath: Text;
    bankName: Text;
    bankAccountName: Text;
    bankAccountNo: Text;
    iban: Text;
  };
  student: {
    fullName: string;
    admissionNo: string;
    fatherName: Text;
    gradeName: string;
    divisionName: Text;
    yearLabel: string;
    year: FeeYear; // the institution's year as it is today: when each term is due
  };
  payment: {
    amount: number;
    receivedOn: string; // ISO date
    issuedOn: string; // ISO date, the day it was saved in UAE time
    mode: PaymentMode;
    reference: Text;
    receiptNo: string;
    beforeVatFils: number;
    vatFils: number;
  };
  fees: FeePlan; // the engine's result for the enrolment's own (frozen) plan
  /**
   * Every term entry of the enrolment, whatever its kind (M14 decision 7), this payment's own included, oldest first.
   * `receiptNo` is the payment's (empty for a carry or a refund); `otherTerm` is the far side of a carry.
   */
  entries: {
    kind?: "payment" | "cancellation" | "refund" | "carry_out" | "carry_in"; // absent = payment
    otherTerm?: number | null;
    receiptNo: string;
    receivedOn: string;
    mode: PaymentMode;
    reference: Text;
    term: number;
    amount: number;
  }[];
};

export type ReceiptLine = { label: string; note: Text; value: string };
export type ReceiptSnapshot = {
  title: "TAX INVOICE";
  institution: {
    name: string;
    address: string;
    phone?: string; // absent when none is printed
    trn: string;
    logo: Text; // storage path
    bank: { name: string; accountName: string; accountNo: string; iban: string };
  };
  invoiceNo: string;
  date: string;
  received: Text; // printed only when the money came in before the day of issue
  student: { name: string; admissionNo: string; parent: string; grade: string; year: string };
  terms: {
    n: Term;
    heading: string;
    lines: ReceiptLine[];
    total: string;
    payments: { date: string; no: string; mode: string; amount: string }[]; // the earlier ones, then this payment
    totalPaid: string;
    pending: string;
  }[];
  vat: { before: string; vat: string; total: string };
  words: string;
  paidBy: string; // "POS · ref. 004512"
  year: { total: string; paid: string; next: Text };
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const plain = (s: Text) => (s ?? "").trim();

/** "(Sep–Nov)" for a run of a term's ticked months, "(Sep, Nov)" when a billed month between is unticked. */
export function monthRange(ticked: number[], term: number[], yearStart: string): string {
  const names = ticked.map((b) => monthName(b, yearStart, true));
  const run = ticked.every((b, i) => i === 0 || term.indexOf(b) === term.indexOf(ticked[i - 1]!) + 1);
  return `(${names.length > 1 && run ? `${names[0]}–${names.at(-1)}` : names.join(", ")})`;
}

export function buildReceiptSnapshot(f: ReceiptFacts): ReceiptSnapshot {
  const { fees, payment: p, student: s, institution: i } = f;
  const isOwn = (e: ReceiptFacts["entries"][number]) =>
    (e.kind ?? "payment") === "payment" && e.receiptNo === p.receiptNo;
  const own = f.entries.filter(isOwn);
  const paidIn = (n: number) => sum(f.entries.filter((e) => e.term === n).map((e) => e.amount));
  const discounts = fees.letter
    .slice(fees.letter.findIndex((l) => l.label === "Total fee") + 1)
    .map((d) => `${d.label}: ${d.value}`)
    .join(" · ");

  const terms = ([1, 2, 3] as const)
    .filter((n) => own.some((e) => e.term === n))
    .map((n) => {
      const { startDate, termMonths } = fees.year;
      const bits = bitsOf(termMonths[n - 1]);
      const name = (b: number) => monthName(b, startDate);
      const lines: ReceiptLine[] = [];
      // tuition first, as F4 (the engine lists it last)
      for (const l of [...fees.lines].sort((a, b) => +(b.kind === "tuition") - +(a.kind === "tuition"))) {
        if (l.basis === "one_time") {
          if (l.term === n && l.amount > 0) lines.push({ label: l.label, note: null, value: formatAed(l.amount) });
          continue;
        }
        const figures = monthFigures(l, fees);
        const ticked = bits.filter((b) => figures[b] !== null);
        const value = sum(ticked.map((b) => figures[b]!));
        if (!ticked.length || value === 0) continue;
        const range = monthRange(ticked, bits, startDate);
        lines.push(
          l.kind === "tuition"
            ? { label: `${l.label} ${range}`, note: discounts || null, value: formatAed(value) }
            : { label: `${l.label}${l.area ? ` · ${l.area}` : ""} ${range}`, note: null, value: formatAed(value) },
        );
      }
      const earlier = f.entries.filter((e) => e.term === n && !isOwn(e));
      const total = fees.terms[n - 1]!;
      return {
        n,
        heading: `Term ${n} fee · ${[...new Set([name(bits[0]!), name(bits.at(-1)!)])].join(" – ")}`,
        lines,
        total: formatAed(total),
        payments: [
          ...earlier.map((e) => ({
            date: formatDate(e.receivedOn),
            no: e.receiptNo,
            mode: entryMode(e),
            amount: formatAed(e.amount),
          })),
          {
            date: formatDate(p.receivedOn),
            no: "this payment",
            mode: modeLine(p.mode, p.reference, " · "),
            amount: formatAed(own.find((e) => e.term === n)!.amount),
          },
        ],
        totalPaid: formatAed(paidIn(n)),
        pending: formatAed(Math.max(0, total - paidIn(n))),
      };
    });

  // the first term that has not fallen due on the day of issue and still has something to pay
  const next = ([1, 2, 3] as const).find((n) => !isDue(n, p.issuedOn, s.year) && fees.terms[n - 1]! > paidIn(n));
  const dueFrom = next && formatDate(termStart(next, s.year));
  const bank = (x: Text) => plain(x);
  return {
    title: "TAX INVOICE",
    institution: {
      name: i.name,
      address: plain(i.address),
      ...printedPhone(i.phone),
      trn: plain(i.trn),
      logo: i.logoPath,
      bank: {
        name: bank(i.bankName),
        accountName: bank(i.bankAccountName),
        accountNo: bank(i.bankAccountNo),
        iban: bank(i.iban),
      },
    },
    invoiceNo: p.receiptNo,
    date: formatDate(p.issuedOn),
    received: p.receivedOn < p.issuedOn ? formatDate(p.receivedOn) : null,
    student: {
      name: s.fullName,
      admissionNo: s.admissionNo,
      parent: plain(s.fatherName),
      grade: s.divisionName ? `${s.gradeName} · ${s.divisionName}` : s.gradeName,
      year: s.yearLabel,
    },
    terms,
    vat: {
      before: formatFils(p.beforeVatFils),
      vat: formatFils(p.vatFils),
      total: formatFils(p.beforeVatFils + p.vatFils),
    },
    words: dirhamsInWords(p.amount),
    paidBy: modeLine(p.mode, p.reference, " · ref. "),
    year: {
      total: formatAed(sum([...fees.terms])),
      paid: formatAed(sum(f.entries.map((e) => e.amount))),
      next: next ? `Term ${next} ${formatAed(fees.terms[next - 1]! - paidIn(next))} due from ${dueFrom}` : null,
    },
  };
}

/** What a term's list says about an entry: the payment's mode, or what moved the money (a carry, a refund, a cancellation). */
function entryMode(e: ReceiptFacts["entries"][number]): string {
  switch (e.kind ?? "payment") {
    case "carry_in":
      return `Carried from Term ${e.otherTerm}`;
    case "carry_out":
      return `Carried to Term ${e.otherTerm}`;
    case "refund":
      return "Refund";
    case "cancellation":
      return "Cancelled";
    default:
      return modeLine(e.mode, e.reference, " · ");
  }
}

export const modeLine = (m: PaymentMode, ref: Text, sep: string) =>
  plain(ref) ? `${MODE[m]}${sep}${plain(ref)}` : MODE[m];
