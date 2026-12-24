// What each mail says (ADR-029, widened 8 Dec 2026): the student's name, the step, and the one figure or note that
// step needs. Nothing else about the family goes into a mail; documents are attached, never linked.
import type { emailKind } from "@/lib/db/schema";
import { andList, firstName } from "@/lib/families/labels";
import { formatClass, formatDate, formatMoney, formatPhone } from "@/lib/format";

export type EmailKind = (typeof emailKind.enumValues)[number];

/** The facts a kind may print. `institution` is in every mail, `student` in every one about a student; the rest belong to one kind each. */
export type MailFacts = {
  student?: string;
  institution: string;
  /** The institution's number (Masters), under its name at the foot of the parents' mails. */
  phone?: string | null;
  /** form_received: the form's reference number. */
  reference?: string;
  /** approved, family_invite, family_password, family_answered, leaving_certificate: the family's first contact, for "Dear …" (gap 3). */
  contact?: string | null;
  /** approved: the grade and the school year ("2027 to 2028"); rereg_open, rereg_reminder: the next one. */
  grade?: string;
  years?: string;
  /** rereg_open, rereg_reminder: the first names of the children asked about; `until` is the last day to answer. */
  children?: string[];
  /** family_invite, family_password, and approved when it carries the invitation: the link to choose a password; else to sign in. */
  link?: string;
  /** family_answered: what was asked to change; health names the child in `student`, `note` why it was declined. */
  about?: "contacts" | "health";
  /** needs_info: the officer's note to the parent; cancelled: what the credit note says it reverses. */
  note?: string;
  /** allocated: "Grade 3 3-A" (`formatClass`). */
  className?: string;
  /** receipt: the receipt number; refund, cancelled: the credit note number. */
  receiptNo?: string;
  creditNoteNo?: string;
  /** fee_reminder, refund_requested: whole dirhams. */
  amount?: number;
  /**
   * fee_reminder: what the amount is made of ("Term 1: AED 1,000"), or what it runs to ("Due to Oct"); staff_expiry:
   * each document that ends; month_reminder: what is to pay by the end of the month, then all that is pending.
   */
  lines?: string[];
  /** refund_requested: the term and who asked. */
  term?: number;
  requestedBy?: string;
  /** salary_slip: "October 2027"; month_reminder: "October". */
  month?: string;
  /** month_reminder: paying online is open at one of the institutions it asks for (gap 15). */
  online?: boolean;
  /** absence, leave_answered: the day or days ("2027-10-25"); leaving_certificate: the last day. leave_answered carries the reason of a rejection in `note`. */
  from?: string;
  until?: string;
  half?: boolean;
  /** leave_answered, transport_answered, family_answered: said yes. */
  approved?: boolean;
  /** transport_answered: what was asked, and its months in words; a start names its area. */
  asks?: "start" | "stop" | "skip";
  months?: string;
  area?: string;
};

/** "28 Oct 2027 to 29 Oct 2027", "half of 25 Oct 2027". */
const daysOf = ({ from = "", until = from, half }: MailFacts) =>
  from === until ? `${half ? "half of " : ""}${formatDate(from)}` : `${formatDate(from)} to ${formatDate(until)}`;

const dear = ({ contact }: MailFacts) => (contact ? `Dear ${contact},` : "");
const invitation = (link: string) => [
  "You can follow the year, the fees and the bus in your Raiz login. Choose a password to start:",
  link,
  "The link works once, for 7 days.",
];

/** Y3: what is asked, until when, and where to answer. A family without a login is not sent to a page it cannot open. */
const reregistration = (f: MailFacts) => [
  dear(f),
  `Re-registration for ${f.years} is open until ${formatDate(f.until ?? "")}. Please answer for ${andList(f.children ?? [])}. It takes two minutes: you only change what is different.`,
  ...(f.link ? ["Answer here, after signing in:", f.link] : ["To answer, please contact the school office."]),
];

const BODY: Record<EmailKind, (f: MailFacts) => { subject: string; lines: string[] }> = {
  // the one mail a stranger can set off (the public form), to an address they typed: it carries the reference the
  // system made and nothing that was typed, so the school's mailbox cannot be made to pass a message on
  form_received: (f) => ({
    subject: `Admission form received · ${f.reference}`,
    lines: [
      "We have received the admission form.",
      `Reference number: ${f.reference}. Please keep it for any question to the school office.`,
    ],
  }),
  needs_info: (f) => ({
    subject: `More information needed · ${f.student}`,
    lines: [
      `We need more information to go on with the admission form for ${f.student}:`,
      f.note ?? "",
      "Please contact the school office.",
    ],
  }),
  rejected: (f) => ({
    subject: `Admission form · ${f.student}`,
    lines: [
      `The admission form for ${f.student} was not accepted.`,
      "For any question, please contact the school office.",
    ],
  }),
  approved: (f) => ({
    subject: `${f.student} is admitted to ${f.institution}`,
    lines: [
      dear(f),
      // the subject has named the child in full
      `${firstName(f.student ?? "")} is admitted to ${formatClass(f.grade ?? "")} for ${f.years}. The admission letter is attached.`,
      ...(f.link ? invitation(f.link) : []),
    ],
  }),
  family_invite: (f) => ({ subject: "Your Raiz login", lines: [dear(f), ...invitation(f.link ?? "")] }),
  family_password: (f) => ({
    subject: "Choose a new password for Raiz",
    lines: [
      dear(f),
      "Someone asked for a new password for your Raiz login. Choose one here:",
      f.link ?? "",
      "The link works once, for one hour. If you did not ask for it, you can ignore this mail.",
    ],
  }),
  allocated: (f) => ({
    subject: `Division allocated · ${f.student}`,
    lines: [`${f.student} is in ${f.className}.`],
  }),
  receipt: (f) => ({
    subject: `Receipt ${f.receiptNo} · ${f.student}`,
    lines: [`Thank you. The receipt ${f.receiptNo} for ${f.student} is attached.`],
  }),
  refund: (f) => ({
    subject: `Refund ${f.creditNoteNo} · ${f.student}`,
    lines: [
      `A refund was recorded for ${f.student}. The refund letter and the credit note ${f.creditNoteNo} are attached.`,
    ],
  }),
  cancelled: (f) => ({
    subject: `Receipt cancelled · ${f.student}`,
    lines: [`A receipt for ${f.student} was cancelled. The credit note ${f.creditNoteNo} is attached.`, f.note ?? ""],
  }),
  fee_reminder: (f) => ({
    subject: `Fee reminder · ${f.student}`,
    lines: [
      `This is a reminder that ${formatMoney(f.amount ?? 0)} is due for ${f.student}.`,
      ...(f.lines ?? []),
      "If you have already paid, please ignore this message.",
    ],
  }),
  refund_requested: (f) => ({
    subject: `Refund requested · ${f.student}`,
    lines: [
      `${f.requestedBy} asked for a refund of ${formatMoney(f.amount ?? 0)} for ${f.student}, Term ${f.term}.`,
      "It waits for your decision on the Refund requests page.",
    ],
  }),
  salary_slip: (f) => ({
    subject: `Salary slip · ${f.month}`,
    lines: [`The salary of ${f.month} is paid. The salary slip is attached.`],
  }),
  staff_expiry: (f) => ({
    subject: "Staff documents that end soon",
    lines: [...(f.lines ?? []), "Each stays on the HR dashboard until its new date is added."],
  }),
  absence: (f) => ({
    subject: `Absent today · ${f.student}`,
    lines: [
      `${f.student} was recorded as absent for ${f.half ? "half of today" : "today"}, ${formatDate(f.from ?? "")}.`,
      "No approved leave covers this absence. Please contact the school office.",
    ],
  }),
  leave_answered: (f) => ({
    subject: `Leave request ${f.approved ? "approved" : "rejected"} · ${f.student}`,
    lines: [
      `The leave request for ${f.student}, ${daysOf(f)}, was ${f.approved ? "approved" : "rejected"}.`,
      f.note ? `Reason: ${f.note}` : "",
    ],
  }),
  // the 28th's, one for a family's children at both institutions (P9, gap 16); `amount` is what the month still asks
  month_reminder: (f) => ({
    subject: `${f.month} fees: ${formatMoney(f.amount ?? 0)}`,
    lines: [
      dear(f),
      ...(f.lines ?? []),
      // a family that never chose a password is not sent to a page it cannot open
      ...(f.link
        ? [`${f.online ? "Pay now" : "See the fees"}, after signing in:`, f.link]
        : ["To pay, please contact the school office."]),
    ],
  }),
  rereg_open: (f) => ({
    subject: `Next school year: ${f.children?.length === 1 ? "is" : "are"} ${andList(f.children ?? [])} coming back?`,
    lines: reregistration(f),
  }),
  rereg_reminder: (f) => ({
    subject: `Reminder: ${f.children?.length === 1 ? "is" : "are"} ${andList(f.children ?? [])} coming back next school year?`,
    lines: reregistration(f),
  }),
  leaving_certificate: (f) => ({
    subject: `Leaving certificate · ${f.student}`,
    lines: [
      dear(f),
      // a leaving may be recorded ahead, so no "has left"
      `The leaving certificate of ${firstName(f.student ?? "")} is attached. The last day at ${f.institution} is ${formatDate(f.from ?? "")}.`,
    ],
  }),
  family_answered: (f) => {
    const what = f.about === "health" ? `the health details of ${f.student}` : "your contact details";
    return {
      subject: f.approved ? "Your change request is done" : "Your change request was declined",
      lines: [
        dear(f),
        f.approved
          ? `${f.institution} has answered your request and saved the change to ${what}.`
          : `${f.institution} declined your request to change ${what}.`,
        f.note ? `Reason: ${f.note}` : "",
      ],
    };
  },
  transport_answered: (f) => ({
    subject: `Transport request ${f.approved ? "accepted" : "declined"} · ${f.student}`,
    lines: f.approved
      ? [
          `The request to ${f.asks === "skip" ? "skip months of" : f.asks} transport for ${f.student} was accepted.`,
          f.asks === "start" ? `Area: ${f.area}. Months: ${f.months}.` : "",
          f.asks === "stop" ? `No transport in: ${f.months}.` : "",
          f.asks === "stop" ? "If a place for next year is already approved, its transport stops too." : "",
          f.asks === "skip" ? `Months skipped: ${f.months}.` : "",
        ]
      : [
          `The request to ${f.asks === "skip" ? "skip months of" : f.asks} transport for ${f.student} was declined.`,
          `Reason: ${f.note}`,
        ],
  }),
};

/** A family's mail in a few words, for "Emails sent" on its record (P11). */
export function mailWords(
  kind: EmailKind,
  {
    student,
    receiptNo,
    creditNoteNo,
    outcome = "answered",
  }: { student?: string | null; receiptNo?: string; creditNoteNo?: string; outcome?: string },
) {
  const words: Partial<Record<EmailKind, string>> = {
    approved: `Admission letter for ${student}`,
    allocated: `Division allocated for ${student}`,
    receipt: `Receipt ${receiptNo} for ${student}`,
    refund: `Refund ${creditNoteNo} for ${student}`,
    cancelled: `Receipt cancelled for ${student}`,
    fee_reminder: `Fee reminder for ${student}`,
    absence: `${student} was recorded as absent`,
    leave_answered: `Leave request for ${student} ${outcome}`,
    transport_answered: `Transport request for ${student} ${outcome}`,
    family_invite: "Invitation to sign in",
    family_password: "Link to choose a new password",
    family_answered: `Change request ${outcome}`,
    month_reminder: "Reminder of the fees to pay",
    rereg_open: "Re-registration for next year is open",
    rereg_reminder: "Reminder to answer for next year",
    leaving_certificate: `Leaving certificate of ${student}`,
  };
  return words[kind] ?? kind;
}

/** Each address once, as first written; empty ones dropped (plan M15 decision 2). */
export function uniqueAddresses(list: (string | null | undefined)[]) {
  const seen = new Set<string>();
  return list.flatMap((a) => {
    const t = a?.trim();
    if (!t || seen.has(t.toLowerCase())) return [];
    seen.add(t.toLowerCase());
    return [t];
  });
}

/** The subject and the plain-text body of one kind, signed with the institution's name and the number to call. */
export function message(kind: EmailKind, facts: MailFacts) {
  const { subject, lines } = BODY[kind](facts);
  return {
    subject,
    text: [...lines.filter(Boolean), "", facts.institution, ...(facts.phone ? [formatPhone(facts.phone)] : [])].join(
      "\n",
    ),
  };
}
