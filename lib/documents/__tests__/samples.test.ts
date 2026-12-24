// Every printed document rendered with fictional data (the wireframes' students), to look at a layout change. Skipped
// unless DOC_SAMPLES names a folder: `DOC_SAMPLES=<folder> pnpm vitest run lib/documents/__tests__/samples.test.ts`
// writes the letter, the leaving certificate, both card sheets, receipts (original, COPY, CANCELLED, two terms), the refund letter and credit
// notes as PDFs. No database, no Storage: the images are the brand's logo and a drawn placeholder.
import { it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { computeFeePlan } from "@/lib/fees";
import { vatSplit } from "@/lib/fees/terms";
import { buildIdCard, buildOtCard, CARD_TEMPLATE, qrPng, type CardFacts } from "@/lib/documents/cards";
import { buildLetterSnapshot, LETTER_TEMPLATE, type LetterFacts } from "@/lib/documents/letter";
import { buildReceiptSnapshot, type ReceiptFacts } from "@/lib/documents/receipt";
import { buildCreditNoteSnapshot, buildRefundSnapshot } from "@/lib/documents/refund";
import { buildCertificate } from "@/lib/documents/certificate";
import { renderCardsPdf } from "@/lib/documents/pdf/cards";
import { renderCertificatePdf } from "@/lib/documents/pdf/certificate";
import { renderLetterPdf } from "@/lib/documents/pdf/letter";
import { renderReceiptPdf } from "@/lib/documents/pdf/receipt";
import { renderCreditNotePdf, renderRefundLetterPdf } from "@/lib/documents/pdf/refund";
import { renderSlipsPdf } from "@/lib/documents/pdf/slip";
import { SLIP_TEMPLATE } from "@/lib/documents/slip";
import { aisha, aprilYear } from "../../../tests/factories";

const out = process.env.DOC_SAMPLES ?? "";
const save = (name: string, pdf: Buffer) => writeFileSync(join(out, `${name}.pdf`), pdf);

const logo = readFileSync("public/brand/logo-colour.png");
// a neutral head-and-shoulders placeholder, never a real child's photo
const photo = () =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="270"><rect width="220" height="270" fill="#d9d4e0"/>` +
        `<circle cx="110" cy="105" r="48" fill="#a79fb3"/><path d="M20 270c0-60 40-95 90-95s90 35 90 95z" fill="#a79fb3"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

const lc = {
  name: "Raiz Learning Centre",
  address: "Example Avenue, Abu Dhabi",
  phone: "+97125550102",
  trn: "100000000000003",
};
const rg = {
  name: "Raiz Global",
  address: "Example Street, Abu Dhabi",
  phone: "+971500000101",
  trn: "100000000000003",
};

const letterFacts: LetterFacts = {
  yearLabel: "2027-2028",
  institution: { name: lc.name, address: lc.address, phone: lc.phone, logoPath: "logo", letterheadPath: null },
  admissionDate: "2026-11-11",
  programName: "Raiz Junior Scholar",
  admissionNo: "RZ-2024-118",
  gradeName: "GRADE-7",
  admissionType: "re_registration",
  student: {
    fullName: "Aisha Rahman",
    dob: "2014-05-14",
    gender: "girl",
    nationalityState: "Indian, Kerala",
    email: "khalid.r@example.com",
    emiratesId: "784-2014-0000000-0",
    emiratesIdValidTo: "2029-08-20",
    mobile: "+971 50 000 0001",
    whatsapp: "+971 50 000 0001",
    photoPath: "photo",
    previousSchool: "Raiz Learning Centre",
    completedClass: "GRADE-6",
    schoolCountry: "UAE",
    curriculum: "CBSE",
    healthConditions: "Nil",
    healthAllergies: null,
    healthMedication: null,
    healthNotes: null,
    villaDetails: "Villa 14, Street 9, Baniyas West",
  },
  guardians: [
    {
      relation: "father",
      fullName: "Khalid Rahman",
      profession: "Engineer",
      email: "khalid.r@example.com",
      mobile: "+971 50 000 0001",
      whatsapp: "+971 50 000 0001",
    },
    {
      relation: "mother",
      fullName: "Noor Rahman",
      profession: "Teacher",
      email: "noor.r@example.com",
      mobile: "+971 55 000 0002",
      whatsapp: "+971 55 000 0002",
    },
  ],
  transport: { optIn: true, areaName: "Baniyas", pickupPoint: null },
  fees: computeFeePlan(aisha),
};

const card = (over: Partial<CardFacts>): CardFacts => ({
  institutionName: lc.name,
  institutionPhone: lc.phone,
  yearLabel: "2027-2028",
  admissionNo: "RZ-2024-118",
  studentName: "Aisha Rahman",
  photoPath: "photo",
  gradeName: "GRADE-7",
  divisionName: "A",
  guardians: [{ relation: "father", fullName: "Khalid Rahman", mobile: "+971500000001" }],
  areaName: "Baniyas",
  ...over,
});
const pupils = [
  card({}),
  card({
    institutionName: rg.name,
    admissionNo: "RZ-2027-007",
    studentName: "Daniel Joseph",
    gradeName: "KG-1",
    guardians: [{ relation: "father", fullName: "Thomas Joseph", mobile: "+971500000007" }],
    areaName: "Al Wathba",
  }),
  card({
    admissionNo: "RZ-2027-031",
    studentName: "Mohammed Abdulrahman Al Example Hashimi",
    gradeName: "GRADE-3",
    photoPath: null,
    guardians: [{ relation: "mother", fullName: "Fatima Abdulrahman Al Example", mobile: null }],
    areaName: "Mohammed Bin Zayed City",
  }),
  card({ admissionNo: "RZ-2027-012", studentName: "Hannah George", gradeName: "GRADE-7", areaName: null }),
];

// Aisha's Term 2 receipt (wireframe F4): T1 paid, 2,000 of T2 by Nomod, this payment by POS.
const receiptFacts = (amount: number, split: [number, number, number]): ReceiptFacts => ({
  institution: {
    ...lc,
    logoPath: "logo",
    bankName: "Example Bank",
    bankAccountName: lc.name,
    bankAccountNo: "0000000000",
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
    ...vatSplit(amount),
  },
  fees: computeFeePlan(aisha),
  entries: [
    { receiptNo: "RLC-T1-2027-0860", receivedOn: "2027-04-10", mode: "cash", reference: null, term: 1, amount: 3317 },
    {
      receiptNo: "RLC-T2-2027-0861",
      receivedOn: "2027-09-07",
      mode: "nomod",
      reference: "05-1187",
      term: 2,
      amount: 2000,
    },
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
  ],
});

const refundStudent = {
  fullName: "Daniel Joseph",
  admissionNo: "RZ-2027-007",
  fatherName: "Thomas Joseph",
  gradeName: "KG-1",
  divisionName: "A",
  yearLabel: "2027-2028",
};

it.runIf(out)("renders every document with fictional data", async () => {
  mkdirSync(out, { recursive: true });
  const img = await photo();
  save(
    "letter",
    await renderLetterPdf(buildLetterSnapshot(letterFacts), { letterhead: null, logo, photo: img }, LETTER_TEMPLATE),
  );
  // the worst case for one page: an uploaded letterhead (DOC_LETTERHEAD names a real one), long values, two discounts
  const letterhead = process.env.DOC_LETTERHEAD
    ? readFileSync(process.env.DOC_LETTERHEAD)
    : await sharp({ create: { width: 2000, height: 300, channels: 3, background: "#ffffff" } })
        .composite([
          { input: await sharp(logo).resize({ height: 170 }).toBuffer(), top: 30, left: 1440 },
          {
            input: Buffer.from(
              `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="44"><rect width="2000" height="44" fill="#6e4099"/></svg>`,
            ),
            top: 240,
            left: 0,
          },
        ])
        .png()
        .toBuffer();
  const long = buildLetterSnapshot({
    ...letterFacts,
    institution: { ...letterFacts.institution, letterheadPath: "letterhead" },
    student: {
      ...letterFacts.student,
      fullName: "Mohammed Abdulrahman Al Example Hashimi",
      email: "mohammed.abdulrahman1985@example.com",
      previousSchool: "The Example International Private School, Abu Dhabi",
      villaDetails: "Villa 214, Street 19, Sector E-12, Mohammed Bin Zayed City, near the Example Park gate 3",
      healthConditions: "Mild asthma; inhaler kept in the school bag. Allergic to peanuts.",
    },
  });
  save("letter-letterhead-long", await renderLetterPdf(long, { letterhead, logo, photo: null }, LETTER_TEMPLATE));
  // a payslip as the owner laid it out (15 Dec 2026), on the printed head and on a letterhead
  const slip = {
    pay: 5103_33,
    net: 4603_33,
    carried: 0,
    snapshot: {
      template: SLIP_TEMPLATE,
      institution: { name: lc.name, logo: "logo", letterhead: null },
      ...{ month: "2027-10", name: "Omar Example", jobTitle: "Teacher, Science", department: "Junior Scholar" },
      ...{ joined: "2025-01-15", days: 29, bank: "Example Bank", iban: "AE000000000000000000001", ministryNo: "1" },
      items: [
        { column: "basic", what: "Basic salary", fils: 3400_00 },
        { column: "allowances", what: "Housing", fils: 1000_00 },
        { column: "allowances", what: "Transport allowance", fils: 600_00 },
        { column: "bonus", what: "Open day", fils: 300_00 },
        { column: "leave", what: "Unpaid leave, 1 day", how: "off basic salary: 3,400 ÷ 30", fils: -113_33 },
        { column: "arrears", what: "Salary of Sep 2027", how: "30 days, finalized without them", fils: -83_34 },
        { column: "advance", what: "Loan repayment", how: "advance of 14 Sep 2027, part 2 of 5", fils: -500_00 },
      ],
    },
  } as const;
  const payslip = { ...slip, snapshot: { ...slip.snapshot, items: [...slip.snapshot.items] } };
  save("payslip", await renderSlipsPdf([payslip], { letterhead: null, logo }));
  save("payslip-letterhead", await renderSlipsPdf([payslip], { letterhead, logo }));
  const leaver = {
    institution: { name: lc.name, logoPath: "logo" },
    studentName: "Meera Thomas",
    admissionNo: "RZ-2027-031",
    dob: "2020-02-04",
    nationality: "Indian",
    parent: "Anil Thomas",
    joinedOn: "2027-04-01",
    gradeName: "GRADE-2",
    divisionName: "A",
    years: "2027 to 2028",
    leftOn: "2028-03-31",
    reason: "Moving to another city",
  };
  save("leaving-certificate", await renderCertificatePdf(buildCertificate(leaver, "RLC-TC-0007"), logo));
  for (const [kind, build] of [
    ["id", buildIdCard],
    ["ot", buildOtCard],
  ] as const) {
    const cards = await Promise.all(
      [...pupils, ...pupils].map(async (f) => {
        const snap = build(f);
        return { snap, photo: f.photoPath ? img : null, qr: await qrPng(snap.qr), template: CARD_TEMPLATE };
      }),
    );
    save(`cards-${kind}`, await renderCardsPdf(cards, `${kind} cards`));
  }
  const one = buildReceiptSnapshot(receiptFacts(1622, [0, 1622, 0]));
  save("receipt", await renderReceiptPdf(one, logo, false));
  save("receipt-copy", await renderReceiptPdf(one, logo, true));
  save("receipt-cancelled", await renderReceiptPdf(one, logo, false, { creditNoteNo: "RLC-CN-2027-0011" }));
  const two = buildReceiptSnapshot({
    ...receiptFacts(3000, [0, 1622, 1378]),
    payment: { ...receiptFacts(3000, [0, 1622, 1378]).payment, issuedOn: "2027-11-16" },
  });
  save("receipt-two-terms", await renderReceiptPdf(two, logo, false));
  const f = receiptFacts(1622, [0, 1622, 0]);
  const many = Array.from({ length: 40 }, (_, i) => ({
    ...f.entries[1]!,
    receiptNo: `RLC-T2-2027-${900 + i}`,
    amount: 50,
  }));
  const longReceipt = buildReceiptSnapshot({ ...f, entries: [...f.entries, ...many] });
  save("receipt-long-copy", await renderReceiptPdf(longReceipt, logo, true, { creditNoteNo: "RLC-CN-2027-0011" }));
  const refund = {
    amount: 760,
    term: 2,
    refundedOn: "2027-11-16",
    mode: "account_transfer" as const,
    reference: "TRF 90417",
    reason: "Transport not used, Nov–Dec 2027",
    creditNoteNo: "RZG-CN-2027-0004",
    ...vatSplit(760),
  };
  const inst = { ...rg, logoPath: "logo" };
  save(
    "refund-letter",
    await renderRefundLetterPdf(
      buildRefundSnapshot({ institution: inst, student: refundStudent, refund }),
      logo,
      false,
    ),
  );
  const credit = (source: Parameters<typeof buildCreditNoteSnapshot>[0]["source"]) =>
    buildCreditNoteSnapshot({
      institution: inst,
      student: refundStudent,
      creditNote: { no: "RZG-CN-2027-0004", issuedOn: "2027-11-16", ...vatSplit(760) },
      source,
    });
  save("credit-note", await renderCreditNotePdf(credit({ kind: "refund", term: 2 }), logo, false));
  save(
    "credit-note-cancel",
    await renderCreditNotePdf(
      credit({ kind: "cancellation", receiptNo: "RZG-T2-2027-0412", receiptDate: "2027-11-15" }),
      logo,
      false,
    ),
  );
});
