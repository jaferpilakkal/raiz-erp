import { describe, expect, it } from "vitest";
import { vatSplit } from "@/lib/fees/terms";
import { renderCreditNotePdf, renderRefundLetterPdf } from "../pdf/refund";
import {
  buildCreditNoteSnapshot,
  buildRefundSnapshot,
  CREDIT_NOTE_TEMPLATES,
  REFUND_LETTER_TEMPLATES,
  type RefundLetterFacts,
} from "../refund";

// Daniel Joseph (fictional), KG-1 · A at Raiz Global: 760 of Term 2 transport not used, refunded by transfer.
const institution = {
  name: "Raiz Global",
  address: "Example Street, Abu Dhabi",
  phone: "+971500000101",
  trn: "100000000000003",
  logoPath: null,
};
const student = {
  fullName: "Daniel Joseph",
  admissionNo: "RZ-2027-007",
  fatherName: "Thomas Joseph",
  gradeName: "KG-1",
  divisionName: "A",
  yearLabel: "2027-2028",
};
const refund: RefundLetterFacts["refund"] = {
  amount: 760,
  term: 2,
  refundedOn: "2027-11-16",
  mode: "account_transfer",
  reference: "TRF 90417",
  reason: "Transport not used, Nov–Dec 2027",
  creditNoteNo: "RZG-CN-2027-0004",
  ...vatSplit(760),
};

describe("buildRefundSnapshot", () => {
  const s = buildRefundSnapshot({ institution, student, refund });
  it("reads as F5 draws it", () => {
    expect(s.title).toBe("REFUND LETTER");
    expect(s.date).toBe("16 Nov 2027");
    expect(s.creditNoteNo).toBe("RZG-CN-2027-0004");
    expect(s.greeting).toBe("Dear Thomas Joseph,");
    expect(s.body).toBe(
      "We have refunded AED 760 (seven hundred sixty dirhams) for Daniel Joseph, RZ-2027-007, KG-1 · A, academic year 2027-2028.",
    );
    expect(s.reason).toBe("Transport not used, Nov–Dec 2027");
    expect(s.paidBack).toBe("Account transfer · TRF 90417 · 16 Nov 2027");
    expect(`${s.vat.before} · ${s.vat.vat}`).toBe("723.81 · 36.19");
    expect(s.refunded).toBe("760.00");
  });
  it("cash has no reference, a missing parent greets Parent, one dirham is singular", () => {
    const c = buildRefundSnapshot({
      institution,
      student: { ...student, fatherName: null, divisionName: null },
      refund: { ...refund, mode: "cash", reference: null, amount: 1, ...vatSplit(1) },
    });
    expect(c.paidBack).toBe("Cash · 16 Nov 2027");
    expect(c.greeting).toBe("Dear Parent,");
    expect(c.body).toContain("AED 1 (one dirham) for Daniel Joseph, RZ-2027-007, KG-1, academic");
  });
});

describe("buildCreditNoteSnapshot", () => {
  it("a refund's credit note", () => {
    const s = buildCreditNoteSnapshot({
      institution,
      student,
      creditNote: { no: "RZG-CN-2027-0004", issuedOn: "2027-11-16", ...vatSplit(760) },
      source: { kind: "refund", term: 2 },
    });
    expect(s).toMatchObject({
      title: "CREDIT NOTE",
      creditNoteNo: "RZG-CN-2027-0004",
      date: "16 Nov 2027",
      reverses: "Refund of Term 2 overpaid",
      institution: {
        name: "Raiz Global",
        address: "Example Street, Abu Dhabi",
        phone: "+971 50 000 0101",
        trn: "100000000000003",
      },
      student: { name: "Daniel Joseph", grade: "KG-1 · A", parent: "Thomas Joseph" },
      vat: { before: "723.81", vat: "36.19", total: "760.00" },
    });
  });
  it("a cancelled 1,922 receipt reverses its own VAT split", () => {
    const split = vatSplit(1922);
    const s = buildCreditNoteSnapshot({
      institution,
      student,
      creditNote: { no: "RZG-CN-2027-0005", issuedOn: "2027-11-17", ...split },
      source: { kind: "cancellation", receiptNo: "RZG-T2-2027-1340", receiptDate: "2027-11-15" },
    });
    expect(s.reverses).toBe("Cancels receipt RZG-T2-2027-1340 of 15 Nov 2027");
    expect(split.beforeVatFils + split.vatFils).toBe(192200);
    expect(s.vat).toEqual({ before: "1,830.48", vat: "91.52", total: "1,922.00" });
  });
});

describe("refund PDFs", () => {
  it("render the letter and the credit note, original and COPY", async () => {
    const letter = buildRefundSnapshot({ institution, student, refund });
    const note = buildCreditNoteSnapshot({
      institution,
      student,
      creditNote: { no: "RZG-CN-2027-0004", issuedOn: "2027-11-16", ...vatSplit(760) },
      source: { kind: "refund", term: 2 },
    });
    for (const buf of [
      await renderRefundLetterPdf(letter, null, false),
      await renderRefundLetterPdf(letter, null, true),
      await renderCreditNotePdf(note, null, false),
      await renderCreditNotePdf(note, null, true),
    ]) {
      expect(buf.subarray(0, 4).toString()).toBe("%PDF");
      expect(buf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    }
    // the v1 ids are on test documents only and print in the v2 layout until the go-live wipe (plan doc-redesign §5)
    expect(REFUND_LETTER_TEMPLATES).toEqual(["refund-letter-v1", "refund-letter-v2"]);
    expect(CREDIT_NOTE_TEMPLATES).toEqual(["credit-note-v1", "credit-note-v2"]);
  }, 30000);
});
