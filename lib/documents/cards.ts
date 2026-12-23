// The ID card and the OT card (requirements §4.9, wireframe screen 9). Pure apart from the QR image: facts in, the
// formatted card out. As with the letter, the snapshot builder is the list of printed details (ADR-008).
import QRCode from "qrcode";
import { formatPhone } from "@/lib/format";

/** Bump when the card layout changes; old versions keep the template they were made with (ADR-008). */
export const CARD_TEMPLATE = "card-3"; // card-3: the "Register" redesign (plan doc-redesign), 1 Dec 2026

type Text = string | null;
export type CardFacts = {
  institutionName: string;
  institutionPhone: Text;
  yearLabel: string; // "2027-2028"
  admissionNo: string;
  studentName: string;
  photoPath: Text; // storage path in the photos bucket
  gradeName: string;
  divisionName: string;
  guardians: { relation: "father" | "mother"; fullName: string; mobile: Text }[];
  areaName: Text;
};

export type CardRow = { label: string; value: string };
/** `photo` is on the ID card only; null prints the placeholder. `qr` is the QR's payload. */
export type CardSnapshot = { header: string; photo?: Text; rows: CardRow[]; qr: string; footer: string };

const plain = (s: Text) => (s ?? "").trim();
const year = (label: string) => label.replace("-", "–");
const klass = (f: CardFacts) => `${f.gradeName} · ${f.divisionName}`;

/**
 * The QR on both cards (the owner, 8 Dec 2026, requirements §4.9): plain text lines, so a phone's camera shows them as
 * they are, a mobile as the screens show it. A parent not on record is left out, and so is a mobile not on record. It
 * is part of the snapshot, so a changed mobile gives the card a new version like any printed detail.
 */
export function qrText(f: CardFacts) {
  const parent = (relation: "father" | "mother", label: string) => {
    const g = f.guardians.find((x) => x.relation === relation);
    if (!g) return [];
    const mobile = plain(g.mobile);
    return [`${label}: ${plain(g.fullName)}`, ...(mobile ? [`${label}'s mobile: ${formatPhone(mobile)}`] : [])];
  };
  return [
    `Name: ${plain(f.studentName)}`,
    `Admission no.: ${f.admissionNo}`,
    `Class: ${klass(f)}`,
    ...parent("father", "Father"),
    ...parent("mother", "Mother"),
  ].join("\n");
}

/** The admission number in a card's QR: its line, or the whole text of a card from before the QR had lines. */
export const cardNumber = (c: Pick<CardSnapshot, "qr">) => /^Admission no\.: (.+)$/m.exec(c.qr)?.[1] ?? c.qr;

/** The student's card. Names print as entered (the wireframe), not upper-cased like the letter. */
export function buildIdCard(f: CardFacts): CardSnapshot {
  return {
    header: `${plain(f.institutionName)} · ${year(f.yearLabel)}`,
    photo: f.photoPath,
    rows: [
      { label: "Name", value: plain(f.studentName) },
      { label: "Admission no.", value: f.admissionNo },
      { label: "Grade · division", value: klass(f) },
    ],
    qr: qrText(f),
    footer: `If found, return to the school office${f.institutionPhone ? `, ${formatPhone(f.institutionPhone)}` : ""}`,
  };
}

/** The parent's card: exactly student name, class, parent name, area and the QR. The parent is the father, else the mother. */
export function buildOtCard(f: CardFacts): CardSnapshot {
  const parent = f.guardians.find((g) => g.relation === "father") ?? f.guardians.find((g) => g.relation === "mother");
  return {
    header: `Parent card · ${plain(f.institutionName)} · ${year(f.yearLabel)}`,
    rows: [
      { label: "Student", value: plain(f.studentName) },
      { label: "Class", value: klass(f) },
      { label: "Parent", value: plain(parent?.fullName ?? null) },
      { label: "Area", value: plain(f.areaName) },
    ],
    qr: qrText(f),
    footer: "Present at pickup",
  };
}

/**
 * The QR image, error correction M. 8 px a module whatever the payload's length: every module is a whole number of
 * pixels, so the fuller code of 8 Dec 2026 stays sharp when the PDF scales it to the printed 17 mm.
 */
export const qrPng = (payload: string) =>
  QRCode.toBuffer(payload, { type: "png", margin: 1, scale: 8, errorCorrectionLevel: "M" });
