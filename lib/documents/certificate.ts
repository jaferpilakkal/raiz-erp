// The leaving certificate (stage 5, Y10): made by itself when a child leaves, for the place it ends. Pure: facts in, the
// formatted page out. As with the letter, the snapshot builder is the list of printed details (ADR-008).
import { formatClass, formatLongDate } from "@/lib/format";

/** Bump when the layout changes; old versions keep the template they were made with (ADR-008). */
export const CERTIFICATE_TEMPLATE = "certificate-1";

type Text = string | null;
/** Who the child is: what a correction may still change. */
export type Leaver = {
  studentName: string;
  admissionNo: string;
  dob: string;
  nationality: Text;
  /** The father, else the mother. */
  parent: Text;
};
export type CertificateFacts = Leaver & {
  institution: { name: string; logoPath: Text };
  /** The first day at this institution, of this stay. */
  joinedOn: string;
  gradeName: string;
  divisionName: Text;
  years: string; // "2027 to 2028"
  leftOn: string;
  reason: string;
};

export type CertificateSnapshot = {
  institution: { name: string; logo: Text };
  number: string;
  date: string;
  rows: { label: string; value: string }[];
};

/** "RLC-TC-0007" (gap 22). */
export const certificateNumber = (shortCode: string, n: number) => `${shortCode}-TC-${String(n).padStart(4, "0")}`;

export function buildCertificate(f: CertificateFacts, number: string): CertificateSnapshot {
  return {
    institution: { name: f.institution.name.trim(), logo: f.institution.logoPath },
    number,
    date: formatLongDate(f.leftOn),
    rows: [
      ...person(f),
      { label: "Joined", value: formatLongDate(f.joinedOn) },
      { label: "Last class", value: `${formatClass(f.gradeName, f.divisionName)}, ${f.years}` },
      { label: "Left on", value: formatLongDate(f.leftOn) },
      { label: "Reason", value: f.reason.trim() },
    ],
  };
}

const person = (f: Leaver) => [
  { label: "Name", value: f.studentName.trim() },
  { label: "Admission number", value: f.admissionNo },
  { label: "Date of birth", value: formatLongDate(f.dob) },
  { label: "Nationality", value: (f.nationality ?? "").trim() },
  { label: "Parent", value: (f.parent ?? "").trim() },
];

/** A correction: who the child is as the record says now, all else as it was printed (DR-32). */
export function correctCertificate(was: CertificateSnapshot, f: Leaver): CertificateSnapshot {
  const now = person(f);
  return {
    // named one by one: the hash reads keys in the builder's order, and jsonb gives them back in its own
    institution: { name: was.institution.name, logo: was.institution.logo },
    number: was.number,
    date: was.date,
    rows: was.rows.map(({ label, value }) => now.find((r) => r.label === label) ?? { label, value }),
  };
}
