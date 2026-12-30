// Document versions (ADR-008, data-model §6 refreshDocuments): rebuild the snapshots, write a version only when a hash
// moved. Runs inside the caller's transaction, so a document is never out of step with the change that caused it.
import { and, asc, eq, exists, gte, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { cardFacts, certificateFacts, certified, latestDocument, letterFacts } from "@/lib/db/documents";
import {
  academicYear,
  certificateCounter,
  document,
  enrolment,
  feePlanLine,
  institution,
  payment,
  student,
} from "@/lib/db/schema";
import { buildIdCard, buildOtCard, CARD_TEMPLATE } from "./cards";
import {
  buildCertificate,
  CERTIFICATE_TEMPLATE,
  certificateNumber,
  correctCertificate,
  type CertificateSnapshot,
} from "./certificate";
import { buildLetterSnapshot, contentHash, LETTER_TEMPLATE, type LetterSnapshot } from "./letter";

type Kind = (typeof document.kind.enumValues)[number];
type Last = Awaited<ReturnType<typeof latestDocument>>;
/**
 * Why a refresh runs: approval writes letter v1; a new photo marks its versions "photo"; a correction (ADR-023) re-prices
 * the letter whatever was paid, and so does a child's return in the same year (C3); anything else is "change".
 */
export type RefreshReason = "approval" | "change" | "photo" | "correction" | "return";

// as `buildLetterSnapshot` titles them
const CONVEYANCE = "Conveyance information";
const REQUIRED = "Transportation required";

/**
 * The letter's snapshot. Once the enrolment is withdrawn (the owner, 30 Dec 2026: the letter is the admission's, and leaving
 * has its certificate) or has a payment that is not cancelled (P2.11, M13 decision 8) every field the
 * fee engine produced (the letter lines), and a bus child's Conveyance information, come from the previous version, unless the refresh
 * is the approval, a correction or a return; the rest is fresh. Before that, the plan decides, so an F2 save re-issues the letter.
 */
async function letterSnapshot(tx: Tx, enrolmentId: string, last: Last, reason: RefreshReason) {
  const snap = buildLetterSnapshot(await letterFacts(tx, enrolmentId));
  if (!last || reason === "approval" || reason === "correction" || reason === "return") return snap;
  const paid = tx
    .select({ id: payment.id })
    .from(payment)
    .where(and(eq(payment.enrolmentId, enrolmentId), isNull(payment.cancelledAt)));
  const [keeps] = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(eq(enrolment.id, enrolmentId), or(eq(enrolment.status, "withdrawn"), exists(paid))));
  if (!keeps) return snap;
  const prev = last.snapshot as LetterSnapshot;
  const conveyance = (x: LetterSnapshot) => x.sections.find((s) => s.title === CONVEYANCE);
  const rides = (x: LetterSnapshot) => conveyance(x)?.rows.some((r) => r.label === REQUIRED && r.value === "YES");
  const old = conveyance(prev);
  // the hash reads keys in the builder's order, and jsonb gives them back in its own
  const kept = old && {
    title: old.title,
    rows: old.rows.map(({ label, value, wide }) => ({ label, value, ...(wide && { wide }) })),
  };
  // for a child with transport the area, the point and the fee stand together; one without it follows a changed area
  const sections =
    kept && (rides(prev) || rides(snap))
      ? snap.sections.map((s) => (s.title === CONVEYANCE ? kept : s))
      : snap.sections;
  return { ...snap, sections, fees: prev.fees };
}

async function write(
  tx: Tx,
  enrolmentId: string,
  kind: Kind,
  last: Last,
  snapshot: object,
  template: string,
  why: {
    first: "approval" | "allocation" | "leaving";
    later: "change" | "photo" | "return" | "leaving";
    /** The enrolment's year is over: what was printed stays as it is (DR-32). */
    closed: boolean;
  },
) {
  const hash = contentHash(snapshot);
  if (last && (why.closed || last.contentHash === hash)) return null;
  const [d] = await tx
    .insert(document)
    .values({
      enrolmentId,
      kind,
      version: (last?.version ?? 0) + 1,
      snapshot,
      contentHash: hash,
      templateVersion: template,
      reason: last ? why.later : why.first,
    })
    .returning({ id: document.id, version: document.version });
  return d;
}

/**
 * The enrolment's letter and cards, each a new version only when a printed detail changed. The letter is born at
 * approval and refreshed only once it exists (a carried-over pupil has none); the cards are born once the enrolment has
 * a division (allocation, requirements §4.9). A year whose last day is over gets no new versions (DR-32). Returns the
 * letter's new version, if one was written.
 */
export async function refreshDocuments(tx: Tx, enrolmentId: string, reason: RefreshReason = "change") {
  // one refresh per enrolment at a time: two saves must not both write version n + 1. Not "for update": an approval locks
  // a bus after it (`keepPlace`), and whoever holds that bus may be writing a note, whose foreign key holds the enrolment
  const [year] = await tx
    .select({ endDate: academicYear.endDate })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(eq(enrolment.id, enrolmentId))
    .for("no key update", { of: enrolment });
  const closed = year!.endDate < today();
  const later = reason === "photo" || reason === "return" ? reason : "change";
  const lastLetter = await latestDocument(tx, enrolmentId, "admission_letter");
  const letter =
    reason === "approval" || lastLetter
      ? await write(
          tx,
          enrolmentId,
          "admission_letter",
          lastLetter,
          await letterSnapshot(tx, enrolmentId, lastLetter, reason),
          LETTER_TEMPLATE,
          { first: "approval", later, closed },
        )
      : null;
  const card = await cardFacts(tx, enrolmentId);
  if (card)
    for (const [kind, build] of [
      ["id_card", buildIdCard],
      ["ot_card", buildOtCard],
    ] as const)
      await write(tx, enrolmentId, kind, await latestDocument(tx, enrolmentId, kind), build(card), CARD_TEMPLATE, {
        first: "allocation",
        later,
        closed,
      });
  return letter;
}

/**
 * After a change to something documents print (masters names, a student's photo or details): refresh every enrolment
 * in scope, of a year that is not over, that already has a document, and correct the certificates of those who left. shortcut: one enrolment at a time (a few queries each); fine for a few hundred
 * students, batch it if a save gets slow.
 */
export async function refreshDocumentsIn(tx: Tx, scope: SQL, reason: RefreshReason = "change") {
  const hasDocument = tx.select({ id: document.id }).from(document).where(eq(document.enrolmentId, enrolment.id));
  const rows = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(academicYear, and(eq(academicYear.id, enrolment.academicYearId), gte(academicYear.endDate, today())))
    .where(and(scope, exists(hasDocument)))
    .orderBy(asc(academicYear.startDate), asc(enrolment.id)); // the order Transportation locks a child's years in
  for (const r of rows) await refreshDocuments(tx, r.id, reason);
  await correctCertificates(tx, scope);
}

/** The next number of an institution's certificates (gap 22), in the caller's transaction: a rollback gives it back. */
async function takeCertificateNumber(tx: Tx, institutionId: string) {
  const [c] = await tx
    .insert(certificateCounter)
    .values({ institutionId, last: 1 })
    .onConflictDoUpdate({
      target: certificateCounter.institutionId,
      set: { last: sql`${certificateCounter.last} + 1` },
    })
    .returning({ last: certificateCounter.last });
  return c!.last;
}

/**
 * The leaving certificate of a place that has ended with the child leaving (Y10), born with the next number of its
 * institution. A child who came back in the same year and leaves again gets a new version with the same number. The
 * caller holds the student.
 */
export async function certifyPlace(tx: Tx, enrolmentId: string) {
  const [at] = await tx
    .select({ institutionId: institution.id, shortCode: institution.shortCode })
    .from(enrolment)
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .where(eq(enrolment.id, enrolmentId))
    .for("no key update", { of: enrolment });
  const last = await latestDocument(tx, enrolmentId, "leaving_certificate");
  const facts = await certificateFacts(tx, enrolmentId);
  const number = last
    ? (last.snapshot as CertificateSnapshot).number
    : certificateNumber(at!.shortCode, await takeCertificateNumber(tx, at!.institutionId));
  const why = { first: "leaving", later: "leaving", closed: false } as const;
  await write(tx, enrolmentId, "leaving_certificate", last, buildCertificate(facts, number), CERTIFICATE_TEMPLATE, why);
}

/**
 * A correction of a child who has left (Y10): their certificate gets a new version, also once its year is over, which is
 * when most are made. Only who the child is moves; a renamed class or institution leaves it as printed (DR-32).
 */
async function correctCertificates(tx: Tx, scope: SQL) {
  const rows = await tx
    .select({
      enrolmentId: enrolment.id,
      last: document,
      studentName: student.fullName,
      admissionNo: student.admissionNo,
      dob: student.dob,
      nationality: student.nationalityState,
      parent: sql<string | null>`(select g.full_name from guardian g where g.family_id = ${student.familyId}
        order by g.relation = 'father' desc limit 1)`,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(
      document,
      and(
        eq(document.enrolmentId, enrolment.id),
        eq(document.kind, "leaving_certificate"),
        sql`${document.version} = (select max(d.version) from document d where d.enrolment_id = ${enrolment.id} and d.kind = ${document.kind})`,
      ),
    )
    .where(and(scope, certified, ne(student.status, "active")))
    .orderBy(asc(enrolment.id));
  for (const { enrolmentId, last, ...now } of rows) {
    const why = { first: "leaving", later: "change", closed: false } as const;
    const snapshot = correctCertificate(last.snapshot as CertificateSnapshot, now);
    await write(tx, enrolmentId, "leaving_certificate", last, snapshot, last.templateVersion, why);
  }
}

export const inScope = {
  /** A student's documents of the institution that changed them; the other's stay as printed (DR-32). */
  student: (id: string, institutionId: string) =>
    and(eq(enrolment.studentId, id), eq(enrolment.institutionId, institutionId))!,
  /** The same for every child of a family: its parents, home and login email are printed on each one's (Q17). */
  family: (id: string, institutionId: string) =>
    and(
      inArray(enrolment.studentId, db().select({ id: student.id }).from(student).where(eq(student.familyId, id))),
      eq(enrolment.institutionId, institutionId),
    )!,
  division: (id: string) => eq(enrolment.divisionId, id),
  institution: (id: string) => eq(enrolment.institutionId, id),
  programs: (ids: string[]) => inArray(enrolment.programId, ids),
  grades: (ids: string[]) => inArray(enrolment.gradeId, ids),
  years: (ids: string[]) => inArray(enrolment.academicYearId, ids),
  /** The year's area (the cards), and the areas of the fees (the letter), at the institution whose areas they are. */
  areas: (ids: string[], institutionId: string) =>
    and(
      eq(enrolment.institutionId, institutionId),
      or(
        inArray(enrolment.areaId, ids),
        inArray(
          enrolment.feePlanId,
          db().select({ id: feePlanLine.feePlanId }).from(feePlanLine).where(inArray(feePlanLine.areaId, ids)),
        ),
      ),
    )!,
};
