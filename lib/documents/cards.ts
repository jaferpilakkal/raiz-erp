// The ID card and the OT card (requirements §4.9, wireframe screen 9). Pure apart from the QR image: facts in, the
// formatted card out. As with the letter, the snapshot builder is the list of printed details (ADR-008).
import QRCode from "qrcode";

/** Bump when the card layout changes; old versions keep the template they were made with (ADR-008). */
export const CARD_TEMPLATE = "card-2"; // card-2: the Raiz brand (Poppins, the purple band and the mark), 20 Nov 2026

type Text = string | null;
export type CardFacts = {
  institutionName: string;
  yearLabel: string; // "2027-2028"
  admissionNo: string;
  studentName: string;
  photoPath: Text; // storage path in the photos bucket
  gradeName: string;
  divisionName: string;
  guardians: { relation: "father" | "mother"; fullName: string }[];
  areaName: Text;
};

export type CardRow = { label: string; value: string };
/** `photo` is on the ID card only; null prints the placeholder. `qr` is the QR's payload. */
export type CardSnapshot = { header: string; photo?: Text; rows: CardRow[]; qr: string; footer: string };

const plain = (s: Text) => (s ?? "").trim();
const year = (label: string) => label.replace("-", "–");
const klass = (f: CardFacts) => `${f.gradeName} · ${f.divisionName}`;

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
    qr: f.admissionNo,
    footer: "If found, return to the school office",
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
    qr: f.admissionNo,
    footer: "Present at pickup",
  };
}

/** The QR image: the admission number only (requirements §4.9). 256 px is sharp at the printed 23 mm. */
export const qrPng = (payload: string) =>
  QRCode.toBuffer(payload, { type: "png", margin: 1, width: 256, errorCorrectionLevel: "M" });
