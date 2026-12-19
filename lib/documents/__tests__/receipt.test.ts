import { describe, expect, it } from "vitest";
import { computeFeePlan } from "@/lib/fees";
import { aisha, aprilYear, ten } from "../../../tests/factories";
import { formatDate } from "@/lib/format";
import { contentHash } from "../letter";
import { Foot } from "../pdf/frame";
import { renderReceiptPdf } from "../pdf/receipt";
import { buildReceiptSnapshot, RECEIPT_TEMPLATE, RECEIPT_TEMPLATES, type ReceiptFacts } from "../receipt";

// Aisha (fictional), GRADE-7 · A at Raiz Learning Centre: Terms 3,317 · 3,622 · 2,716; T1 paid, 2,000 of T2 paid.
const EARLY = { receiptNo: "RLC-T2-2027-0861", receivedOn: "2027-09-07", mode: "nomod", reference: "05-1187" } as const;
const T1 = { receiptNo: "RLC-T1-2027-0860", receivedOn: "2027-04-10", mode: "cash", reference: null } as const;
const facts = (amount: number, split: [number, number, number], over: Partial<ReceiptFacts["payment"]> = {}) => {
  const entries: ReceiptFacts["entries"] = [
    { ...T1, term: 1, amount: 3317 },
    { ...EARLY, term: 2, amount: 2000 },
    ...split.flatMap((a, i) =>
      a
        ? [
            {
              receiptNo: "RLC-T2-2027-1342",
              receivedOn: "2027-11-15",
              mode: "pos" as const,
              reference: "004512",
              term: i + 1,
              amount: a,
            },
          ]
        : [],
    ),
  ];
  return {
    institution: {
      name: "Raiz Learning Centre",
      address: "Example Avenue, Abu Dhabi",
      phone: "+97125550102",
      trn: "100000000000003",
      logoPath: null,
      bankName: "Example Bank",
      bankAccountName: "Raiz Learning Centre",
      bankAccountNo: null,
      iban: "AE00 0000 0000 0000 0000 000",
    },
    student: {
      fullName: "Aisha Rahman",
      admissionNo: "RZ-2024-118",
      fatherName: "Khalid Rahman",
      gradeName: "GRADE-7",
      divisionName: "A",
      yearLabel: "2027-2028",
      year: aprilYear,
    },
    payment: {
      amount,
      receivedOn: "2027-11-15",
      issuedOn: "2027-11-15",
      mode: "pos",
      reference: "004512",
      receiptNo: "RLC-T2-2027-1342",
      beforeVatFils: Math.round((amount * 100 * 100) / 105),
      vatFils: amount * 100 - Math.round((amount * 100 * 100) / 105),
      ...over,
    },
    fees: computeFeePlan(aisha),
    entries,
  } satisfies ReceiptFacts;
};

describe("buildReceiptSnapshot", () => {
  const snap = buildReceiptSnapshot({
    ...facts(1622, [0, 1622, 0]),
    payment: { ...facts(1622, [0, 1622, 0]).payment, beforeVatFils: 154476, vatFils: 7724 },
  });

  it("Aisha's 1,622 prints Term 2 alone, as F4", () => {
    expect(snap.terms).toHaveLength(1);
    const t = snap.terms[0]!;
    expect(t.heading).toBe("Term 2 fee · September – December");
    expect(t.lines).toEqual([
      {
        label: "Tuition fee (Sep–Dec)",
        note: "Sibling discount: 10% on tuition fee · Staff child discount: 5% + AED 100 on tuition fee",
        value: "2,102",
      },
      { label: "Robotics club fee (Sep–Dec)", note: null, value: "200" },
      { label: "Transportation fee · Baniyas (Sep–Dec)", note: null, value: "1,320" },
    ]);
    expect(t).toMatchObject({ total: "3,622", totalPaid: "3,622", pending: "0" });
    expect(t.payments).toEqual([
      { date: formatDate("2027-09-07"), no: "RLC-T2-2027-0861", mode: "Nomod · 05-1187", amount: "2,000" },
      { date: "15 Nov 2027", no: "this payment", mode: "POS · 004512", amount: "1,622" },
    ]);
  });

  it("splits the VAT from the stored fils, words the amount and names mode and reference", () => {
    expect(snap.vat).toEqual({ before: "1,544.76", vat: "77.24", total: "1,622.00" });
    expect(snap.words).toBe("One thousand six hundred twenty-two dirhams only");
    expect(snap.paidBy).toBe("POS · ref. 004512");
    expect(snap.invoiceNo).toBe("RLC-T2-2027-1342");
    expect(snap.received).toBeNull(); // the money came in the day it was issued
    expect(snap.student).toMatchObject({ parent: "Khalid Rahman", grade: "GRADE-7 · A" });
  });

  it("carries the year line: total, paid, and the next term not yet due", () => {
    expect(snap.year).toEqual({ total: "9,655", paid: "6,939", next: "Term 3 2,716 due from 1 Jan 2028" });
  });

  it("a 3,000 payment prints Terms 2 and 3, and Received when it came in earlier", () => {
    const s = buildReceiptSnapshot(facts(3000, [0, 1622, 1378], { issuedOn: "2027-11-16" }));
    expect(s.terms.map((t) => t.n)).toEqual([2, 3]);
    expect(s.terms[1]).toMatchObject({
      heading: "Term 3 fee · January – March",
      total: "2,716",
      totalPaid: "1,378",
      pending: "1,338",
    });
    expect(s.received).toBe("15 Nov 2027");
    expect(s.year.next).toBe("Term 3 1,338 due from 1 Jan 2028");
  });

  it("a hash that is stable and moves with a printed detail", () => {
    const again = buildReceiptSnapshot({
      ...facts(1622, [0, 1622, 0]),
      payment: { ...facts(1622, [0, 1622, 0]).payment, beforeVatFils: 154476, vatFils: 7724 },
    });
    expect(contentHash(again)).toBe(contentHash(snap));
    expect(contentHash({ ...snap, invoiceNo: "RLC-T2-2027-1343" })).not.toBe(contentHash(snap));
  });

  it("a month unticked in the middle lists the months instead of a range", () => {
    const f = facts(1622, [0, 1622, 0]);
    const fees = computeFeePlan({
      ...aisha,
      diff: { ...aisha.diff, months: { transport: ten(0b1111111 ^ 0b0010000) /* Oct */ } },
    });
    const t = buildReceiptSnapshot({ ...f, fees }).terms[0]!.lines.find((l) => l.label.startsWith("Transportation"))!;
    expect(t.label).toBe("Transportation fee · Baniyas (Sep, Nov, Dec)");
  });
});

describe("a receipt issued after a carry and a refund (plan M14 decision 7)", () => {
  const day = { receivedOn: "2027-11-15", mode: "pos", reference: null } as const;
  const f = facts(1000, [0, 0, 1000]);
  const entries: ReceiptFacts["entries"] = [
    { ...T1, term: 1, amount: 3317 },
    { receiptNo: "RLC-T2-2027-0861", receivedOn: "2027-09-07", mode: "nomod", reference: null, term: 2, amount: 4382 },
    { ...day, receiptNo: "", kind: "carry_out", otherTerm: 3, term: 2, amount: -760 },
    { ...day, receiptNo: "", kind: "carry_in", otherTerm: 2, term: 3, amount: 760 },
    { ...day, receiptNo: "", kind: "refund", otherTerm: null, term: 3, amount: -60 },
    { ...day, receiptNo: "RLC-T2-2027-1342", term: 3, amount: 1000 },
  ];
  const s = buildReceiptSnapshot({ ...f, entries });
  it("lists the carry and the refund and adds up", () => {
    const t = s.terms[0]!;
    expect(s.terms).toHaveLength(1);
    expect(t.n).toBe(3);
    expect(t.payments.map((p) => [p.mode, p.amount])).toEqual([
      ["Carried from Term 2", "760"],
      ["Refund", "-60"],
      ["POS · 004512", "1,000"],
    ]);
    expect(t).toMatchObject({ total: "2,716", totalPaid: "1,700", pending: "1,016" });
    expect(s.year.paid).toBe("8,639"); // 3,317 + 4,382 - 760 + 760 - 60 + 1,000
  });
  it("the Term 2 side reads Carried to Term 3", () => {
    const two = buildReceiptSnapshot({
      ...facts(100, [0, 100, 0]),
      entries: [...entries.slice(0, 3), { ...day, receiptNo: "RLC-T2-2027-1342", term: 2, amount: 100 }],
    }).terms[0]!;
    expect(two.payments.map((p) => [p.mode, p.amount])).toEqual([
      ["Nomod", "4,382"],
      ["Carried to Term 3", "-760"],
      ["POS · 004512", "100"],
    ]);
    expect(two.totalPaid).toBe("3,722");
  });
});

describe("renderReceiptPdf", () => {
  const snap = buildReceiptSnapshot(facts(1622, [0, 1622, 0]));
  const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  // react-pdf stores page text as glyph ids, so a mark shows in the size and the fonts' subsets, not as a string
  it("draws COPY and CANCELLED only when asked, on one page, amounts in Poppins Tabular", async () => {
    const plain = await renderReceiptPdf(snap, null, false);
    const copy = await renderReceiptPdf(snap, null, true);
    const stamped = await renderReceiptPdf(snap, null, true, { creditNoteNo: "RLC-CN-2027-0011" });
    expect(plain.subarray(0, 4).toString()).toBe("%PDF");
    expect(new Set([plain.length, copy.length, stamped.length]).size).toBe(3);
    expect(plain.toString("latin1")).toMatch(/\/BaseFont\s*\/[A-Z]{6}\+PoppinsTabular-Regular/);
    for (const pdf of [plain, copy, stamped]) expect(pages(pdf)).toBe(1);
    expect(RECEIPT_TEMPLATE).toBe("receipt-v2");
    expect(RECEIPT_TEMPLATES).toEqual(["receipt-v1", "receipt-v2"]); // v1: test receipts only, until the go-live wipe
  }, 30000);

  it("a receipt with many earlier payments runs on to a second page", async () => {
    const f = facts(1622, [0, 1622, 0]);
    const earlier = Array.from({ length: 40 }, (_, i) => ({
      ...EARLY,
      receiptNo: `RLC-T2-2027-${900 + i}`,
      amount: 50,
    }));
    const long = buildReceiptSnapshot({ ...f, entries: [...f.entries, ...earlier.map((e) => ({ ...e, term: 2 }))] });
    expect(pages(await renderReceiptPdf(long, null, true, { creditNoteNo: "RLC-CN-2027-0011" }))).toBe(2);
  }, 30000);

  it("past one page, every page's foot repeats the number and the marks (the title's stamps are on page 1 only)", () => {
    const line = (props: Parameters<typeof Foot>[0], pageNumber: number, totalPages: number) =>
      (Foot(props).props as { render: (p: { pageNumber: number; totalPages: number }) => string }).render({
        pageNumber,
        totalPages,
      });
    const id = "Tax invoice RLC-T2-2027-1342";
    expect(line({ id, copy: true, cancelled: "RLC-CN-2027-0011" }, 2, 2)).toBe(
      "Tax invoice RLC-T2-2027-1342 · CANCELLED · RLC-CN-2027-0011 · COPY · Page 2 of 2",
    );
    expect(line({ id, copy: true }, 1, 2)).toBe("Tax invoice RLC-T2-2027-1342 · COPY · Page 1 of 2");
    expect(line({ id }, 1, 1)).toBe(" "); // one page: no foot (a space keeps react-pdf's fixed text alive)
  });
});
