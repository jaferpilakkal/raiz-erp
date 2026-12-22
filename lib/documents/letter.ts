// The admission letter's snapshot (ADR-008, requirements §4.7, wireframe screen 7). Pure: facts in, the formatted
// page out. The snapshot builder IS the list of printed details: whatever it reads, a change to it is a new version.
import { createHash } from "node:crypto";
import type { FeePlan, LetterLine } from "@/lib/fees";
import { formatAed, printedPhone } from "@/lib/format";

/** Bump when the PDF layout changes; old versions keep the template they were made with (ADR-008). */
export const LETTER_TEMPLATE = "letter-4"; // letter-4: letter-3 on the designer's letterhead page (plan changes-9dec), 10 Dec 2026

type Text = string | null;
export type LetterFacts = {
  yearLabel: string;
  institution: { name: string; address: Text; phone: Text; logoPath: Text; letterheadPath: Text };
  admissionDate: Text; // ISO date
  programName: string;
  admissionNo: string;
  gradeName: string;
  admissionType: "new" | "re_registration" | null;
  student: {
    fullName: string;
    dob: string;
    gender: "girl" | "boy";
    nationalityState: Text;
    email: Text;
    emiratesId: Text;
    emiratesIdValidTo: Text;
    mobile: Text;
    whatsapp: Text;
    photoPath: Text;
    previousSchool: Text;
    completedClass: Text;
    schoolCountry: Text;
    curriculum: Text;
    healthConditions: Text;
    healthAllergies: Text;
    healthMedication: Text;
    healthNotes: Text;
    villaDetails: Text;
  };
  guardians: {
    relation: "father" | "mother";
    fullName: string;
    profession: Text;
    mobile: Text;
    whatsapp: Text;
    email: Text;
  }[];
  /** `areaId` chooses the fee printed beside the area, when the year has lines for two. */
  transport: { optIn: boolean; areaId?: Text; areaName: Text; pickupPoint: Text };
  fees: FeePlan; // the engine's result for the enrolment's own (frozen) plan
};

export type LetterRow = { label: string; value: string; wide?: true };
export type LetterSnapshot = {
  title: string;
  institution: { name: string; address: string; phone?: string; letterhead: Text; logo: Text }; // storage paths; phone: absent when none is printed
  photo: Text; // storage path in the photos bucket
  sections: { title: string; rows: LetterRow[] }[];
  fees: LetterLine[]; // the engine's letter lines, unchanged
};

const up = (s: Text) => (s ?? "").trim().toUpperCase();
const plain = (s: Text) => (s ?? "").trim();
/** "2014-05-14" → "14-05-2014", as the template prints dates. */
const dmy = (iso: Text) => (iso ? iso.split("-").reverse().join("-") : "");
/** Health's four fields in the one row; Conditions alone prints exactly as before, so no letter's hash moves. */
const medical = (s: LetterFacts["student"]) =>
  [
    up(s.healthConditions),
    ...(
      [
        ["ALLERGIES", s.healthAllergies],
        ["MEDICATION", s.healthMedication],
        ["NOTES", s.healthNotes],
      ] as const
    ).map(([label, v]) => up(v) && `${label}: ${up(v)}`),
  ]
    .filter(Boolean)
    .join("; ");
const row = (label: string, value: string): LetterRow => ({ label, value });
const wide = (label: string, value: string): LetterRow => ({ label, value, wide: true });

export function buildLetterSnapshot(f: LetterFacts): LetterSnapshot {
  const s = f.student;
  const parent = (relation: "father" | "mother") => {
    const g = f.guardians.find((x) => x.relation === relation);
    return [
      wide(`Name of the ${relation}`, up(g?.fullName ?? null)),
      row("Profession", up(g?.profession ?? null)),
      row("Email ID", plain(g?.email ?? null)),
      row("Mobile number", plain(g?.mobile ?? null)),
      row("WhatsApp number", plain(g?.whatsapp ?? null)),
    ];
  };
  const t = f.transport;
  const transportLines = f.fees.lines.filter((l) => l.kind === "transport");
  const transportLine = transportLines.find((l) => l.areaId === t.areaId) ?? transportLines[0];
  return {
    title: `ADMISSION FORM ${f.yearLabel}`,
    // a letterhead replaces the printed logo, name and address; the name stays for the PDF's metadata
    institution: f.institution.letterheadPath
      ? { name: f.institution.name, address: "", letterhead: f.institution.letterheadPath, logo: null }
      : {
          name: f.institution.name,
          address: plain(f.institution.address),
          ...printedPhone(f.institution.phone),
          letterhead: null,
          logo: f.institution.logoPath,
        },
    photo: s.photoPath,
    sections: [
      {
        title: "Admission details",
        rows: [
          row("Date of admission", dmy(f.admissionDate)),
          row("Admitted program", up(f.programName)),
          row("Admission number", f.admissionNo),
          row("Admitted class", up(f.gradeName)),
          row("Admission type", f.admissionType === "new" ? "NEW ADMISSION" : f.admissionType ? "RE-REGISTRATION" : ""),
        ],
      },
      {
        title: "Student details",
        rows: [
          wide("Name of the student", up(s.fullName)),
          row("Date of birth", dmy(s.dob)),
          row("Gender", up(s.gender)),
          row("Nationality & state", up(s.nationalityState)),
          row("Email ID", plain(s.email)),
          row("Emirates ID number", plain(s.emiratesId)),
          row("Valid upto", dmy(s.emiratesIdValidTo)),
          row("Mobile number", plain(s.mobile)),
          row("WhatsApp number", plain(s.whatsapp)),
        ],
      },
      { title: "Parent details", rows: [...parent("father"), ...parent("mother")] },
      {
        title: "Previous academic information",
        rows: [
          row("Previous school name", up(s.previousSchool)),
          row("Completed class", up(s.completedClass)),
          row("Country", up(s.schoolCountry)),
          row("Curriculum", up(s.curriculum)),
          wide("Medical information", medical(s)),
        ],
      },
      {
        title: "Conveyance information",
        rows: [
          row("Transportation required", t.optIn ? "YES" : "NO"),
          row("Area", up(t.areaName)),
          wide("Pick/drop point (villa address)", t.optIn ? up(t.pickupPoint || s.villaDetails) : ""),
          row("Transportation fee / month", t.optIn && transportLine ? formatAed(transportLine.amount) : ""),
        ],
      },
    ],
    fees: f.fees.letter,
  };
}

/** sha256 of a snapshot as built (key order is the builder's, so equal snapshots hash equally); letters and cards alike. */
export const contentHash = (s: object) => createHash("sha256").update(JSON.stringify(s)).digest("hex");

/** The template's lines (PDF and Letter tab alike): two fields side by side, a wide field on its own. */
export function layoutRows(rows: LetterRow[]): LetterRow[][] {
  const out: LetterRow[][] = [];
  for (const r of rows) {
    const last = out.at(-1);
    if (!r.wide && last?.length === 1 && !last[0].wide) last.push(r);
    else out.push([r]);
  }
  return out;
}

/**
 * The template's fee block: particulars on the left, terms and totals on the right, then one line per discount
 * (the engine's order, data-model §7).
 */
export function splitFees(fees: LetterLine[]) {
  const t1 = fees.findIndex((l) => l.label === "Term 1 fee");
  const total = fees.findIndex((l) => l.label === "Total fee");
  return { left: fees.slice(0, t1), right: fees.slice(t1, total + 1), discounts: fees.slice(total + 1) };
}
