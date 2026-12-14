// The refund letter and the credit note (plan M14 decision 6, wireframe F5). Pure like the receipt's builder: facts in,
// the formatted page out; stored snapshots never change (ADR-026). Money is whole dirhams, the VAT split in fils (ADR-025).
import { dirhamsInWords, formatAed, formatDate, formatFils, printedPhone } from "@/lib/format";
import { modeLine, plain, type PaymentMode, type Text } from "./receipt";

export const REFUND_LETTER_TEMPLATE = "refund-letter-v2"; // the documents' frame (plan doc-redesign), 1 Dec 2026
export const CREDIT_NOTE_TEMPLATE = "credit-note-v2";
/** shortcut: the v1 ids (test documents only) render in the v2 layout until the go-live wipe, as RECEIPT_TEMPLATES. */
export const REFUND_LETTER_TEMPLATES = ["refund-letter-v1", REFUND_LETTER_TEMPLATE];
export const CREDIT_NOTE_TEMPLATES = ["credit-note-v1", CREDIT_NOTE_TEMPLATE];

type Institution = { name: string; address: Text; phone: Text; trn: Text; logoPath: Text };
type Student = {
  fullName: string;
  admissionNo: string;
  fatherName: Text;
  gradeName: string;
  divisionName: Text;
  yearLabel: string;
};

export type RefundLetterFacts = {
  institution: Institution;
  student: Student;
  refund: {
    amount: number;
    term: number;
    refundedOn: string; // ISO date
    mode: PaymentMode;
    reference: Text;
    reason: string;
    creditNoteNo: string;
    beforeVatFils: number;
    vatFils: number;
  };
};

export type RefundLetterSnapshot = {
  title: "REFUND LETTER";
  institution: { name: string; logo: Text };
  date: string;
  creditNoteNo: string;
  greeting: string;
  body: string;
  reason: string;
  paidBack: string; // "Account transfer · TRF 90417 · 16 Nov 2027"
  vat: { before: string; vat: string };
  refunded: string;
};

const grade = (s: Student) => (s.divisionName ? `${s.gradeName} · ${s.divisionName}` : s.gradeName);
const total = (before: number, vat: number) => formatFils(before + vat);

export function buildRefundSnapshot(f: RefundLetterFacts): RefundLetterSnapshot {
  const { refund: r, student: s, institution: i } = f;
  const words = dirhamsInWords(r.amount)
    .replace(/ only$/, "")
    .toLowerCase(); // as F5 draws it: "seven hundred sixty dirhams"
  return {
    title: "REFUND LETTER",
    institution: { name: i.name, logo: i.logoPath },
    date: formatDate(r.refundedOn),
    creditNoteNo: r.creditNoteNo,
    greeting: `Dear ${plain(s.fatherName) || "Parent"},`,
    body: `We have refunded AED ${formatAed(r.amount)} (${words}) for ${s.fullName}, ${s.admissionNo}, ${grade(s)}, academic year ${s.yearLabel}.`,
    reason: r.reason,
    paidBack: `${modeLine(r.mode, r.reference, " · ")} · ${formatDate(r.refundedOn)}`,
    vat: { before: formatFils(r.beforeVatFils), vat: formatFils(r.vatFils) },
    refunded: total(r.beforeVatFils, r.vatFils),
  };
}

export type CreditNoteFacts = {
  institution: Institution;
  student: Student;
  creditNote: { no: string; issuedOn: string; beforeVatFils: number; vatFils: number };
  /** What it reverses: a cancelled receipt, or the overpaid part of a term that was refunded. */
  source: { kind: "cancellation"; receiptNo: string; receiptDate: string } | { kind: "refund"; term: number };
};

export type CreditNoteSnapshot = {
  title: "CREDIT NOTE";
  institution: { name: string; address: string; phone?: string; trn: string; logo: Text };
  creditNoteNo: string;
  date: string;
  reverses: string;
  student: { name: string; admissionNo: string; parent: string; grade: string; year: string };
  vat: { before: string; vat: string; total: string };
};

export function buildCreditNoteSnapshot(f: CreditNoteFacts): CreditNoteSnapshot {
  const { creditNote: c, student: s, institution: i, source } = f;
  return {
    title: "CREDIT NOTE",
    institution: {
      name: i.name,
      address: plain(i.address),
      ...printedPhone(i.phone),
      trn: plain(i.trn),
      logo: i.logoPath,
    },
    creditNoteNo: c.no,
    date: formatDate(c.issuedOn),
    reverses:
      source.kind === "cancellation"
        ? `Cancels receipt ${source.receiptNo} of ${formatDate(source.receiptDate)}`
        : `Refund of Term ${source.term} overpaid`,
    student: {
      name: s.fullName,
      admissionNo: s.admissionNo,
      parent: plain(s.fatherName),
      grade: grade(s),
      year: s.yearLabel,
    },
    vat: {
      before: formatFils(c.beforeVatFils),
      vat: formatFils(c.vatFils),
      total: total(c.beforeVatFils, c.vatFils),
    },
  };
}
