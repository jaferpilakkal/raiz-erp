// Every mail the system writes (ADR-029; widened by the owner on 8 Dec 2026, plan changes-8dec PR 5). A mail goes out
// after its step is saved, never inside that step's transaction; one message per address; every attempt is a row in
// `email_send`. This file is the only writer of that table (guard test).
import { and, inArray, isNotNull, sql, TransactionRollbackError } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { db, type Tx } from "@/lib/db/client";
import { collectionList, owingBefore, type CollectionFilters } from "@/lib/db/collection";
import { certificatesToMail } from "@/lib/db/certificates";
import { latestDocument } from "@/lib/db/documents";
import {
  answerMail,
  changeAnswerMail,
  enrolmentMail,
  familyMail,
  formMail,
  hrMail,
  parentAddresses,
  requestMail,
  reregMail,
  slipMail,
  transportMail,
} from "@/lib/db/email";
import { document, emailSend, payment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { CertificateSnapshot } from "@/lib/documents/certificate";
import type { LetterSnapshot } from "@/lib/documents/letter";
import type { ReceiptSnapshot } from "@/lib/documents/receipt";
import { slipFileName } from "@/lib/documents/slip";
import { emailOn, withMailbox, type Mail } from "@/lib/email/mailer";
import { siteUrl } from "@/lib/env";
import { message, uniqueAddresses, type MailFacts } from "@/lib/email/messages";
import { monthName } from "@/lib/fees/terms";
import { formatClass, formatMoney, formatMonth } from "@/lib/format";
import { monthWords } from "@/lib/transport/months";
import { recordPrints } from "./collection/print";
import { claimInvitation, undoInvitation } from "./family/login";

// loaded when a mail is built: a static import pulls react-pdf into scripts/ops (tsx runs them as CommonJS, and
// @react-pdf/hyphenate has only an "import" export), which broke the nightly retention step (10 Dec 2026)
const pdfs = () => import("@/lib/documents/read");

/** What to write about. Money documents are named by their rows: a refund is its letter, then its credit note. */
export type EmailJob =
  | { kind: "form_received" | "rejected" | "approved"; applicationId: string }
  | { kind: "needs_info"; applicationId: string; note: string }
  | { kind: "allocated"; enrolmentId: string }
  | { kind: "fee_reminder"; enrolmentId: string; amount: number; lines: string[] }
  | { kind: "receipt" | "refund" | "cancelled"; documentIds: string[] }
  | { kind: "refund_requested"; requestId: string }
  | { kind: "absence"; enrolmentId: string; day: string; half: boolean }
  | { kind: "leave_answered"; requestId: string }
  /** `months`: those an accepted one really changed, where a month passed while it waited. */
  | { kind: "transport_answered"; requestId: string; months?: number }
  /** The token of the link the mail carries: in memory only, never stored or logged. */
  | { kind: "family_invite" | "family_password"; familyId: string; token: string }
  /** `institutionId`: the one the parent is told answered. */
  | { kind: "family_answered"; requestId: string; institutionId: string }
  /** `ids`: the rows of `re_registration` it asks about, all of one family. */
  | { kind: "rereg_open" | "rereg_reminder"; familyId: string; ids: string[] }
  /** The place the child left from. It goes once for each leaving, and only when the child owes nothing (Q42 B). */
  | { kind: "leaving_certificate"; enrolmentId: string }
  | { kind: "salary_slip"; lineId: string }
  | { kind: "staff_expiry"; institutionId: string; lines: string[] };

/** `off`: email is not set up. `gone`: the subject no longer exists. `no_address`: nobody to write to; no row. */
export type SendOutcome =
  { state: "off" | "gone" | "no_address" } | { state: "sent" | "failed"; sent: string[]; failed: string[] };

type Doc = typeof document.$inferSelect;
type File = { filename: string; content: Buffer };
type Plan = {
  to: (string | null)[];
  facts: MailFacts;
  applicationId?: string;
  enrolmentId?: string;
  salaryLineId?: string;
  institutionId?: string;
  familyId?: string;
  /** approved: whose login may be invited with the letter, and the address the invitation goes to. */
  login?: { familyId: string; email: string };
  documents: Doc[];
  /** Attached to a mail that has no `documents`. */
  files?: File[];
};

async function plan(job: EmailJob): Promise<Plan | null> {
  switch (job.kind) {
    case "form_received":
    case "needs_info":
    case "rejected": {
      const a = await formMail(job.applicationId);
      if (!a) return null;
      const facts = { student: a.student, institution: a.institution, phone: a.phone, reference: a.reference };
      return {
        to: a.to,
        applicationId: job.applicationId,
        documents: [],
        facts: job.kind === "needs_info" ? { ...facts, note: job.note } : facts,
      };
    }
    case "approved": {
      const e = await enrolmentMail({ applicationId: job.applicationId });
      const letter = e && (await latestDocument(db(), e.enrolmentId, "admission_letter"));
      if (!e || !letter) return null;
      return {
        to: e.to,
        applicationId: job.applicationId,
        enrolmentId: e.enrolmentId,
        familyId: e.familyId,
        login: e.email ? { familyId: e.familyId, email: e.email } : undefined,
        documents: [letter],
        facts: {
          student: e.student,
          institution: e.institution,
          phone: e.phone,
          contact: e.contact,
          grade: e.grade,
          years: e.years,
        },
      };
    }
    case "allocated":
    case "fee_reminder": {
      const e = await enrolmentMail({ enrolmentId: job.enrolmentId });
      if (!e) return null;
      const facts = { student: e.student, institution: e.institution, phone: e.phone };
      return {
        to: e.to,
        enrolmentId: e.enrolmentId,
        familyId: e.familyId,
        documents: [],
        facts:
          job.kind === "allocated"
            ? { ...facts, className: formatClass(e.grade, e.division) }
            : { ...facts, amount: job.amount, lines: job.lines },
      };
    }
    case "receipt":
    case "refund":
    case "cancelled": {
      const rows = await db().select().from(document).where(inArray(document.id, job.documentIds));
      const documents = job.documentIds.flatMap((id) => rows.filter((d) => d.id === id));
      // every document a money document of one student, or nothing is sent
      const first = documents[0];
      if (!first || documents.length !== job.documentIds.length) return null;
      const { MONEY_KINDS } = await pdfs();
      if (documents.some((d) => !MONEY_KINDS.includes(d.kind) || d.enrolmentId !== first.enrolmentId)) return null;
      const e = await enrolmentMail({ enrolmentId: first.enrolmentId });
      if (!e) return null;
      const snap = (kind: string) =>
        documents.find((d) => d.kind === kind)?.snapshot as { creditNoteNo?: string; reverses?: string } | undefined;
      return {
        to: e.to,
        enrolmentId: e.enrolmentId,
        familyId: e.familyId,
        documents,
        facts: {
          student: e.student,
          institution: e.institution,
          phone: e.phone,
          receiptNo: (documents.find((d) => d.kind === "receipt")?.snapshot as ReceiptSnapshot | undefined)?.invoiceNo,
          creditNoteNo: snap("credit_note")?.creditNoteNo,
          note: job.kind === "cancelled" ? snap("credit_note")?.reverses : undefined,
        },
      };
    }
    case "refund_requested": {
      const r = await requestMail(job.requestId);
      return (
        r && {
          to: r.to,
          enrolmentId: r.enrolmentId,
          documents: [],
          facts: {
            student: r.student,
            institution: r.institution,
            amount: r.amount,
            term: r.term,
            requestedBy: r.requestedBy,
          },
        }
      );
    }
    case "absence": {
      const e = await enrolmentMail({ enrolmentId: job.enrolmentId });
      if (!e) return null;
      const facts = { student: e.student, institution: e.institution, phone: e.phone };
      return {
        to: e.to,
        enrolmentId: e.enrolmentId,
        familyId: e.familyId,
        documents: [],
        facts: { ...facts, from: job.day, half: job.half },
      };
    }
    case "leave_answered": {
      const r = await answerMail(job.requestId);
      return r && { ...r, documents: [] };
    }
    case "transport_answered": {
      const r = await transportMail(job.requestId);
      if (!r) return null;
      return {
        to: r.to,
        enrolmentId: r.enrolmentId,
        familyId: r.familyId,
        documents: [],
        facts: {
          student: r.student,
          institution: r.institution,
          phone: r.phone,
          approved: r.outcome === "accepted",
          asks: r.kind,
          months: monthWords(job.months ?? r.months, r.year),
          area: r.area ?? undefined,
          note: r.answerReason ?? undefined,
        },
      };
    }
    case "family_invite":
    case "family_password": {
      const f = await familyMail(job.familyId);
      return (
        f && {
          to: [f.email],
          familyId: job.familyId,
          documents: [],
          facts: { institution: f.institution, phone: f.phone, contact: f.contact, link: linkTo(job.token) },
        }
      );
    }
    case "family_answered": {
      const r = await changeAnswerMail(job.requestId, job.institutionId);
      return r && { ...r, documents: [] };
    }
    case "rereg_open":
    case "rereg_reminder": {
      const r = await reregMail(job.familyId, job.ids);
      return (
        r && {
          to: r.to,
          familyId: job.familyId,
          documents: [],
          facts: { ...r.facts, link: r.hasLogin ? `${siteUrl()}/family/sign-in` : undefined },
        }
      );
    }
    case "leaving_certificate": {
      const [due] = await certificatesToMail(db(), job.enrolmentId);
      const e = due && (await enrolmentMail({ enrolmentId: job.enrolmentId }));
      if (!e) return null;
      const { certificateFile } = await pdfs();
      const file = await certificateFile(due.doc.snapshot as CertificateSnapshot, due.doc.templateVersion, due.doc.version); // prettier-ignore
      return {
        to: e.to,
        enrolmentId: e.enrolmentId,
        familyId: e.familyId,
        documents: [due.doc],
        files: [{ filename: file.name, content: file.pdf }],
        facts: {
          student: e.student,
          institution: e.institution,
          phone: e.phone,
          contact: e.contact,
          from: e.endedOn!,
        },
      };
    }
    case "salary_slip": {
      const s = await slipMail(job.lineId);
      if (!s) return null;
      const { slipsPdf } = await pdfs();
      return {
        to: s.to,
        salaryLineId: job.lineId,
        documents: [],
        files: [{ filename: slipFileName(s.slips), content: await slipsPdf(s.slips) }],
        facts: { institution: s.institution, month: formatMonth(s.month) },
      };
    }
    case "staff_expiry": {
      const h = await hrMail(job.institutionId);
      return (
        h && {
          to: h.to,
          institutionId: job.institutionId,
          documents: [],
          facts: { institution: h.institution, lines: job.lines },
        }
      );
    }
  }
}

/** Each a receipt whose payment was made online, so no member of staff took it. */
async function areOnlineReceipts(documents: Doc[]) {
  if (documents.some((d) => d.kind !== "receipt")) return false;
  const online = await db()
    .select({ id: payment.id })
    .from(payment)
    .where(
      and(
        inArray(
          payment.id,
          documents.map((d) => d.paymentId!),
        ),
        isNotNull(payment.onlinePaymentId),
      ),
    );
  return online.length === documents.length;
}

const linkTo = (token: string) => `${siteUrl()}/family/choose-password?token=${token}`;

type Attempt = { to: string; error: string | null };
class NotDelivered extends Error {
  constructor(readonly attempts: Attempt[]) {
    super("no address took the mail");
  }
}

/**
 * Sends one mail to each address on file and records each attempt. Never called inside another transaction. A
 * money document goes through the print record (`via = 'email'`): the first email of a receipt is its original and
 * every later print says COPY (P2.9); when no address took it, the print is taken back, so the original is still to
 * come. The admission letter's mail also invites a family that has no login: claimed before it is sent, taken back
 * when it did not reach the login email. `by` is null for the mails no member of staff sets off.
 */
export async function sendEmail(job: EmailJob, by: { id: string } | null): Promise<SendOutcome> {
  if (!emailOn()) return { state: "off" };
  const p = await plan(job);
  if (!p) return { state: "gone" };
  const to = uniqueAddresses(p.to);
  if (!to.length) return { state: "no_address" };

  const plain = message(job.kind, p.facts);
  const token = p.login && (await claimInvitation(p.login.familyId, p.login.email));
  const invited = token ? message(job.kind, { ...p.facts, link: linkTo(token) }) : plain;
  // the invitation to take back when it does not arrive: one claimed here, or the one this mail is
  const claimed = token
    ? { familyId: p.login!.familyId, token, to: p.login!.email }
    : job.kind === "family_invite"
      ? { ...job, to: to[0]! }
      : null;
  const toLogin = (address: string) => address.toLowerCase() === p.login?.email.toLowerCase();
  const arrived = (address: string) => attempts.some((a) => !a.error && a.to.toLowerCase() === address.toLowerCase());
  const deliver = async (attachments?: File[]) =>
    (await withMailbox(async (send) => {
      const attempts: Attempt[] = [];
      for (const address of to)
        attempts.push({
          to: address,
          // the invitation is the login email's alone: a copy to another address carries the letter only
          error: await send({
            to: address,
            fromName: p.facts.institution,
            ...(toLogin(address) ? invited : plain),
            attachments,
          }),
        });
      return attempts;
    })) ?? [];

  const sentAt = new Date(); // one moment for the attempt: the screens read its rows together
  const record = async (tx: Tx, attempts: Attempt[]): Promise<SendOutcome> => {
    await tx.insert(emailSend).values(
      attempts.map((a) => ({
        kind: job.kind,
        documentId: p.documents[0]?.id,
        applicationId: p.applicationId,
        enrolmentId: p.enrolmentId,
        salaryLineId: p.salaryLineId,
        institutionId: p.institutionId,
        familyId: p.familyId,
        toAddress: a.to,
        status: a.error ? ("failed" as const) : ("sent" as const),
        error: a.error,
        sentBy: by?.id,
        sentAt,
      })),
    );
    const sent = attempts.filter((a) => !a.error).map((a) => a.to);
    const failed = attempts.filter((a) => a.error).map((a) => a.to);
    return { state: sent.length ? "sent" : "failed", sent, failed };
  };
  // one at a time for one certificate: the withdrawal's own mail, the day's run and the hourly one may meet
  if (job.kind === "leaving_certificate")
    return withActor(by?.id ?? null, "email", async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`certificate:${job.enrolmentId}`}))`);
      const [due] = await certificatesToMail(tx, job.enrolmentId);
      return due?.doc.id === p.documents[0]!.id ? record(tx, await deliver(p.files)) : { state: "gone" };
    });

  let attempts: Attempt[] = [];
  try {
    const { letterFileName, letterPdf, MONEY_KINDS, moneyPdf } = await pdfs();
    const money = p.documents.filter((d) => MONEY_KINDS.includes(d.kind));
    if (money.length) {
      // the system sends one money document of its own accord: the receipt of a payment made online
      if (!by && !(await areOnlineReceipts(money))) throw new Error("A money document is mailed by a member of staff");
      attempts = await recordPrints(
        by,
        money.map((d) => d.id),
        "email",
        async (copies, tx: Tx) => {
          const files = await Promise.all(money.map((d, i) => moneyPdf(d, copies[i]!, tx)));
          const done = await deliver(files.map((f) => ({ filename: f.name, content: f.pdf })));
          if (done.every((a) => a.error)) throw new NotDelivered(done);
          return done;
        },
      ).catch((e: unknown) => {
        if (e instanceof NotDelivered) return e.attempts;
        throw e;
      });
    } else {
      const letter = p.documents[0];
      const snap = letter?.snapshot as LetterSnapshot | undefined;
      attempts = await deliver(
        letter && snap
          ? [
              {
                filename: letterFileName(snap, letter.version),
                content: await letterPdf(snap, letter.templateVersion),
              },
            ]
          : p.files,
      );
    }
  } finally {
    if (claimed && !arrived(claimed.to)) await undoInvitation(claimed.familyId, claimed.token);
  }

  return withActor(by?.id ?? null, "email", (tx) => record(tx, attempts));
}

/**
 * One family's reminder of the 28th (P9): each address's `sent` row is written before its mail goes, and taken back
 * (a savepoint) when the mailbox refuses it, which leaves a `failed` row. A run beside this one waits on that row and
 * then passes it, so an address gets one mail a month. Returns false when the mailbox refused one.
 */
export async function sendMonthReminder(
  send: (mail: Mail) => Promise<string | null>,
  { familyId, month, to, ...mail }: Omit<Mail, "to"> & { familyId: string; month: string; to: string[] },
) {
  return withActor(null, "email", async (tx) => {
    let taken = true;
    for (const toAddress of to) {
      const row = { kind: "month_reminder" as const, familyId, month, toAddress };
      let refused: string | null = null;
      await tx
        .transaction(async (claim) => {
          const made = await claim
            .insert(emailSend)
            .values({ ...row, status: "sent" })
            .onConflictDoNothing()
            .returning({ id: emailSend.id });
          if (!made.length) return;
          refused = await send({ to: toAddress, ...mail });
          if (refused) claim.rollback();
        })
        .catch((e: unknown) => {
          if (!(e instanceof TransactionRollbackError)) throw e;
        });
      if (!refused) continue;
      await tx.insert(emailSend).values({ ...row, status: "failed", error: refused });
      taken = false;
    }
    return taken;
  });
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * F1's reminders (the owner, 8 Dec 2026): for each ticked student who still owes under the list's own filters, the
 * amount the Pending tab shows, worked out again here (never taken from the browser): by term, or up to the chosen
 * month. A year that is over is asked for by its name, and what the student still owes that institution for earlier years
 * with the year's own (DR-10); with a Term chosen the mail is about that term alone. `job` is null for a student with no
 * address on file. The caller authorizes each row's institution.
 */
export async function feeReminders(user: AuthUser, f: CollectionFilters, ids: string[], today: string) {
  const { rows } = await collectionList(user, { ...f, payment: "pending" }, today);
  const picked = new Set(ids);
  const owing = rows.filter((r) => picked.has(r.id));
  const term = f.month ? undefined : f.term;
  const before = owing.length && !term ? await owingBefore(user, f, today) : [];
  const addresses = await parentAddresses(owing.map((r) => r.id));
  const month = f.month && monthName(0, f.month, true);
  const yearOf = (r: { yearLabel: string }) => r.yearLabel.replace("-", " to ");
  return owing.flatMap((r) => {
    const over = r.yearEnds < today;
    const past = [
      ...before.filter((b) => b.studentId === r.studentId && b.institutionId === r.institutionId),
      ...(over && !term ? [r] : []),
    ]
      // no more than the year still owes in all, as the parent's Fees say: a term paid above its total counts there
      .map((b) => ({ year: yearOf(b), owed: Math.min(b.pending, sum(b.terms.map((t) => t.total - t.paid))) }))
      .filter((b) => b.owed > 0)
      .sort((a, b) => a.year.localeCompare(b.year));
    const terms = r.terms
      .map((t, i) => ({ n: i + 1, owed: t.due ? Math.max(t.total - t.paid, 0) : 0 }))
      .filter((t) => t.owed > 0 && (!term || t.n === term));
    const own =
      over && !term
        ? { amount: 0, lines: [] }
        : month
          ? {
              amount: r.pending,
              lines: [
                past.length ? `Up to ${month}: ${formatMoney(r.pending)}` : `This is for the fees up to ${month}.`,
              ],
            }
          : {
              amount: sum(terms.map((t) => t.owed)),
              lines: terms.map((t) => `Term ${t.n}${over ? ` of ${yearOf(r)}` : ""}: ${formatMoney(t.owed)}`),
            };
    const amount = own.amount + sum(past.map((b) => b.owed));
    if (!amount) return []; // a year that is over, where one term holds what another lacks
    const lines = [...own.lines, ...past.map((b) => `Still owed for ${b.year}: ${formatMoney(b.owed)}`)];
    const job: EmailJob | null = addresses.has(r.id)
      ? { kind: "fee_reminder", enrolmentId: r.id, amount, lines }
      : null;
    return [{ institutionId: r.institutionId, job }];
  });
}

/**
 * The mails of forms being purged (retention, requirements §6 Q10): a rejected form's, inside the purge's own
 * transaction, the only one the trigger lets delete them (migration s1_guards). Returns which, for their audit copies.
 */
export async function purgeFormEmails(tx: Tx, applicationIds: string[]) {
  const gone = await tx
    .delete(emailSend)
    .where(inArray(emailSend.applicationId, applicationIds))
    .returning({ id: emailSend.id });
  return gone.map((g) => g.id);
}
