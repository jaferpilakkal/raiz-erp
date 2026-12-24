// Re-registering a child (stage 5, Y3 and Y4): what the page holds, what counts as a change, what next year costs and
// where the question stands. Pure.
import { computeFeePlan, SIBLING_DISCOUNT, type FeeInput } from "@/lib/fees";
import { bitsOf } from "@/lib/fees/terms";
import { saysNothing } from "./to-student";

export type ReregValues = {
  email: string;
  fatherMobile: string | null;
  fatherWhatsapp: string | null;
  fatherEmail: string | null;
  motherMobile: string | null;
  motherWhatsapp: string | null;
  motherEmail: string | null;
  /** One of the areas of the institution the child goes to; "" while it has none of this year's name (KG 2). */
  areaId: string;
  villaDetails: string;
  transportOptIn: boolean;
  /** Null: the address. */
  pickupPoint: string | null;
  healthConditions: string | null;
  healthAllergies: string | null;
  healthMedication: string | null;
  emiratesId: string | null;
  emiratesIdValidTo: string | null;
};

/** "Changed" on Submissions (Y6), as `re_registration.changed` keeps it. */
export const CHANGED = {
  contacts: "Contacts",
  home: "Home",
  transport: "Transport",
  health: "Health",
  emirates_id: "Emirates ID",
  photo: "Photo",
} as const;
/** A section, or within Contacts the login email itself: an answer that kept it never writes it on the record. */
export type Changed = keyof typeof CHANGED | "email";
const ORDER: Changed[] = ["contacts", "email", "home", "transport", "health", "emirates_id", "photo"];
/** "Contacts, Home", or "Nothing". */
export const changedWords = (changed: readonly string[]) =>
  changed.flatMap((c) => (c in CHANGED ? [CHANGED[c as keyof typeof CHANGED]] : [])).join(", ") || "Nothing";

/** The columns of an answer's form that the page of Y4 asks, by their section; the other ones are copied from the record. */
const ANSWERED: Record<string, Changed> = {
  email: "email",
  mobile: "contacts",
  whatsapp: "contacts",
  fatherMobile: "contacts",
  fatherWhatsapp: "contacts",
  fatherEmail: "contacts",
  motherMobile: "contacts",
  motherWhatsapp: "contacts",
  motherEmail: "contacts",
  areaId: "home",
  villaDetails: "home",
  transportOptIn: "transport",
  pickupPoint: "transport",
  medicalInfo: "health",
  healthAllergies: "health",
  healthMedication: "health",
  emiratesId: "emirates_id",
  emiratesIdValidTo: "emirates_id",
};
type Row = Record<string, unknown>;
/** The columns a save of the office moves; one left out of it is not, nor is the NIL a section writes for a blank. */
const moved = (was: Row, patch: Row) => {
  const value = (v: unknown) => (v == null || (typeof v === "string" && saysNothing(v)) ? null : v);
  return Object.keys(patch).filter((k) => patch[k] !== undefined && value(patch[k]) !== value(was[k]));
};

/** The first column of a save that is the record's own, on an answer's form: also a number of a parent it does not name. */
export const recordOnly = (was: Row, patch: Row) =>
  moved(was, patch).find(
    (k) =>
      !(k in ANSWERED) || (/^(father|mother)/.test(k) && !was[`${k.startsWith("father") ? "father" : "mother"}Name`]),
  );

/** The sections of an answer once the office has corrected it: approval writes only these on the record. */
export function correctedSections(changed: readonly string[], was: Row, patch: Row): Changed[] {
  const now = new Set([...changed, ...moved(was, patch).map((k) => ANSWERED[k])]);
  if (now.has("email")) now.add("contacts");
  return ORDER.filter((k) => now.has(k));
}

const CONTACTS = [
  "email",
  "fatherMobile",
  "fatherWhatsapp",
  "fatherEmail",
  "motherMobile",
  "motherWhatsapp",
  "motherEmail",
] as const;
const HEALTH = ["healthConditions", "healthAllergies", "healthMedication"] as const;

const said = (v: string | null) => v?.trim() ?? "";
const health = (v: string | null) => (saysNothing(v) ? "" : said(v));

/**
 * Where what is sent differs from the record (gap 9); `sent` names the files and the pin that came with it, and `own`
 * that the form has another number of the child's own than the record, which the page does not show.
 */
export function changedSections(
  was: ReregValues,
  now: ReregValues,
  sent: { pin: boolean; photo: boolean; emiratesId: boolean; own?: boolean },
): Changed[] {
  const point = (v: ReregValues) => said(v.pickupPoint) || said(v.villaDetails);
  const differs: Record<Changed, boolean> = {
    contacts: !!sent.own || CONTACTS.some((k) => said(was[k]) !== said(now[k])),
    email: said(was.email) !== said(now.email),
    home: was.areaId !== now.areaId || said(was.villaDetails) !== said(now.villaDetails),
    transport:
      was.transportOptIn !== now.transportOptIn || (now.transportOptIn && (sent.pin || point(was) !== point(now))),
    health: HEALTH.some((k) => health(was[k]) !== health(now[k])),
    emirates_id:
      sent.emiratesId || was.emiratesId !== now.emiratesId || was.emiratesIdValidTo !== now.emiratesIdValidTo,
    photo: sent.photo,
  };
  return ORDER.filter((k) => differs[k]);
}

/** The child's own number is often a parent's, which the page does not show: it follows that parent's new one. */
export function childNumber(own: string | null, parents: { was: string | null; now: string | null }[]) {
  const moved = own && parents.find((p) => p.was === own && p.now);
  return (moved ? moved.now : own) ?? parents.find((p) => p.now)?.now ?? null;
}

/** The sibling discount is shown when it was given this year (Y4); the office checks it again at approval. */
export const withSibling = (input: FeeInput): FeeInput =>
  input.discounts?.some((d) => d.kind === "sibling")
    ? input
    : { ...input, discounts: [...(input.discounts ?? []), SIBLING_DISCOUNT] };

/** Y4's fees with one area's transport or none: a line for each fee that costs something, tuition last. */
export function reregTable(input: FeeInput, transport: { area: string; monthly: number } | null) {
  const plan = computeFeePlan({ ...input, transport });
  const lines = plan.lines
    .filter((l) => l.annual > 0)
    .map((l) => {
      const months = l.basis === "monthly" ? `, ${bitsOf(l.months).length} months` : "";
      const label = l.kind === "transport" ? "Transport" : l.kind === "tuition" ? "Tuition" : l.label;
      return { key: l.key, label: `${label}${months}`, amount: l.annual };
    });
  return { lines, year: plan.totals.year, terms: plan.terms };
}
export type ReregTable = ReturnType<typeof reregTable>;

/** Where the question of next year stands for a child who was asked (Y3). */
export type QuestionState = "ask" | "sent" | "not_coming" | "placed" | "call";

/**
 * `call`: nobody answered by the last day, or the office rejected the form that was sent. An answer that was sent can be
 * changed until the last day (`open`), and until the school approves it.
 */
export function questionState(
  q: { answer: "re_register" | "not_coming_back" | null; formStatus: string | null; placed: boolean; closes: string },
  day: string,
): { state: QuestionState; open: boolean } {
  if (q.placed) return { state: "placed", open: false };
  const open = day <= q.closes;
  if (q.answer === "re_register") {
    const waits = q.formStatus === "submitted" || q.formStatus === "needs_info";
    return waits ? { state: "sent", open } : { state: "call", open: false };
  }
  if (q.answer === "not_coming_back") return { state: "not_coming", open };
  return open ? { state: "ask", open } : { state: "call", open };
}
