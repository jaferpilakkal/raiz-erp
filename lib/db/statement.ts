// The term statement's facts (F4, plan M14 decision 10): what one term of one pupil's plan is made of, what is paid and
// what is pending. A print view: no number, no VAT, nothing stored, nothing logged.
import { eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { monthRange, plain } from "@/lib/documents/receipt";
import { bitsOf, type Term } from "@/lib/fees/terms";
import { formatAed } from "@/lib/format";
import { studentFees } from "./collection";
import { db } from "./client";
import { institution } from "./schema";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Null when the pupil is outside `collectionScope`. Lines worded as the receipt's: "Tuition fee (Jan–Mar)". */
export async function termStatement(user: AuthUser, enrolmentId: string, term: Term, today: string) {
  const f = await studentFees(user, enrolmentId, today);
  if (!f) return null;
  const [i] = await db().select().from(institution).where(eq(institution.id, f.header.institutionId));
  if (!i) return null;
  const t = f.terms[term - 1]!;
  const bits = bitsOf(f.feeYear.termMonths[term - 1]);
  const lines: { label: string; value: string }[] = [];
  // tuition first, as the receipt and F4
  for (const l of [...f.lines].sort((a, b) => +(b.kind === "tuition") - +(a.kind === "tuition"))) {
    if (l.basis === "one_time") {
      if (l.term === term && l.amount > 0) lines.push({ label: l.label, value: formatAed(l.amount) });
      continue;
    }
    const ticked = bits.filter((b) => l.figures[b] !== null);
    if (!ticked.length || sum(ticked.map((b) => l.figures[b]!)) === 0) continue;
    const value = formatAed(sum(ticked.map((b) => l.figures[b]!)));
    const name = l.kind === "tuition" ? l.label : `${l.label}${l.area ? ` · ${l.area}` : ""}`;
    lines.push({ label: `${name} ${monthRange(ticked, bits, f.feeYear.startDate)}`, value });
  }
  const pick = (x: string | null) => plain(x);
  return {
    term,
    institution: {
      name: i.name,
      logoPath: i.logoPath,
      bank: [
        pick(i.bankName),
        pick(i.bankAccountName),
        i.bankAccountNo && `Account ${pick(i.bankAccountNo)}`,
        i.iban && `IBAN ${pick(i.iban)}`,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    student: { name: f.header.studentName, admissionNo: f.header.admissionNo, grade: f.header.grade },
    dueFrom: t.dueFrom,
    lines,
    total: t.total,
    paid: t.paid,
    pending: Math.max(t.total - t.paid, 0),
  };
}
export type TermStatement = NonNullable<Awaited<ReturnType<typeof termStatement>>>;
