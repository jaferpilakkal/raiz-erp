import { env } from "@/lib/env";

/** Whole dirhams: 9655 → "9,655" (standards §2). */
export const formatAed = (n: number) => n.toLocaleString("en-US");

/** Fils as dirhams with two decimals, from integers only: 154476 becomes "1,544.76" (ADR-025). */
export const formatFils = (fils: number) =>
  `${formatAed(Math.floor(fils / 100))}.${String(fils % 100).padStart(2, "0")}`;

const ONES =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const rest = r < 20 ? ONES[r - 1] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[(r % 10) - 1]}` : "");
  return [h ? `${ONES[h - 1]} hundred` : "", r ? rest : ""].filter(Boolean).join(" ");
}

/** An amount in words for the receipt: 1292 becomes "One thousand two hundred ninety-two dirhams only". 1 to 9,999,999. */
export function dirhamsInWords(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 9_999_999) throw new Error("dirhamsInWords: out of range");
  const m = Math.floor(n / 1_000_000);
  const t = Math.floor((n % 1_000_000) / 1000);
  const words = [
    m ? `${below1000(m)} million` : "",
    t ? `${below1000(t)} thousand` : "",
    n % 1000 ? below1000(n % 1000) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `${words[0]!.toUpperCase()}${words.slice(1)} ${n === 1 ? "dirham" : "dirhams"} only`;
}

/** A salary in words: 167667 fils is "One thousand six hundred seventy-six dirhams and sixty-seven fils only". */
export function filsInWords(fils: number): string {
  const [d, f] = [Math.floor(fils / 100), fils % 100];
  const words = (n: number) => dirhamsInWords(n).replace(/ dirhams? only$/, "");
  const head = d ? `${words(d)} ${d === 1 ? "dirham" : "dirhams"}` : "Zero dirhams";
  return `${head}${f ? ` and ${words(f).toLowerCase()} fils` : ""} only`;
}

export const MONTH_NAMES = "January February March April May June July August September October November December".split(" "); // prettier-ignore
const MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));
/** "2027-09-07" → "7 Sep 2027". A fixed table: the runtime's en-GB says "Sept" on one Node and "Sep" on another. */
export const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

const WEEKDAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
/** "2028-03-31" → "31 March 2028": a day as the leaving certificate prints it. */
export const formatLongDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTH_NAMES[m! - 1]} ${y}`;
};
/** "2027-10-25" → "Monday 25 October 2027": the day under a dashboard's title. A fixed table, as `formatDate`. */
export const formatDay = (iso: string) =>
  `${WEEKDAYS[new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay()]} ${formatLongDate(iso)}`;

/** "2027-10" → "Oct 2027". */
export const formatMonth = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** "2027-04-01" → "April 2027". */
export const formatMonthName = (day: string) => `${MONTH_NAMES[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/** 4 → "1 April": the day a financial year starts on. */
export const formatYearStart = (month: number) => `1 ${MONTH_NAMES[month - 1]}`;

/** A moment, shown in the display time zone (Asia/Dubai): "14 Nov 2026, 13:05". */
export const formatDateTime = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: env().APP_TIMEZONE,
  });

/** A moment's time of day in the display time zone: "14:02". */
export const formatClock = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: env().APP_TIMEZONE });

/**
 * Payments to match (P12): when a member of staff took the money at the counter, with the day where it was another one
 * than the online payment's.
 */
export function paidAtCounter(at: Date, paidAt: Date) {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: env().APP_TIMEZONE });
  const on = day(at) === day(paidAt) ? "" : ` on ${formatDate(day(at))}`;
  return `Already paid at the counter${on} at ${formatClock(at)}`;
}

// ---- The display-format layer (docs/plans/ui-redesign.md §5): no screen prints a raw value. ----

/** The one mark for "nothing" (an en dash); `<Empty />` draws it. */
export const EMPTY = "–";

/** "GRADE-3" → "Grade 3", "KG-1" → "KG 1", "PRE-KG" → "Pre-KG"; any other name is shown as stored. */
export function formatGrade(name: string): string {
  const grade = /^GRADE-(\d+)$/.exec(name);
  if (grade) return `Grade ${grade[1]}`;
  const kg = /^KG-(\d+)$/.exec(name);
  if (kg) return `KG ${kg[1]}`;
  return name === "PRE-KG" ? "Pre-KG" : name;
}

/** (GRADE-3, A) → "Grade 3 A"; (KG-1, none) → "KG 1"; the joined label "GRADE-4 · B" → "Grade 4 B". */
export function formatClass(grade: string, division?: string | null): string {
  let g = grade;
  let d = division;
  const at = g.indexOf(" · ");
  if (d === undefined && at >= 0) [g, d] = [g.slice(0, at), g.slice(at + 3)]; // a division name may hold " · " too
  return d ? `${formatGrade(g)} ${d}` : formatGrade(g);
}

/** "2027-2028" → "2027–2028" (en dash); with `ay` "AY 2027–2028". */
export function formatYear(label: string, opts: { ay?: boolean } = {}): string {
  const text = label.replace("-", "–");
  return opts.ay ? `AY ${text}` : text;
}

/** "2027 to 2028", as the mails and the leaving certificate name a school year. */
export const yearWords = (y: { startDate: string; endDate: string }) => {
  const [from, until] = [y.startDate.slice(0, 4), y.endDate.slice(0, 4)];
  return from === until ? from : `${from} to ${until}`;
};

/** Several years by name: "2027–2028 and 2028–2029" (two institutions whose current years differ). */
export const formatYears = (labels: readonly string[], opts: { ay?: boolean } = {}) =>
  formatYear(labels.map((l) => formatYear(l)).join(" and "), opts);

/** "new" → "New admission" ("New" with `short`, for a column headed "Type"); "re_registration" → "Re-registration". */
export function formatAdmissionType(type: string, opts: { short?: boolean } = {}): string {
  if (type === "new") return opts.short ? "New" : "New admission";
  return type === "re_registration" ? "Re-registration" : type;
}

/** (2, 25) → "2 of 25". */
export const formatSeats = (allocated: number, capacity: number) => `${allocated} of ${capacity}`;

/** A division with no seat left (draws the tag "Full"). */
export const isFull = (allocated: number, capacity: number) => allocated >= capacity;

/** Whole dirhams with the currency: 2700 → "AED 2,700"; −500 → "−AED 500" (a real minus sign, U+2212). */
export const formatMoney = (n: number) => (n < 0 ? `−AED ${formatAed(-n)}` : `AED ${formatAed(n)}`);

/** What Nomod says was paid: "AED 1,800", or "AED 1,800.50" where it is not whole dirhams (or not in dirhams). */
export const formatPaid = (fils: number, currency: string) =>
  `${currency} ${fils % 100 ? formatFils(fils) : formatAed(fils / 100)}`;

/** Phones are stored as "+971" + number. UAE mobile "+971500000000" → "+971 50 000 0000"; landline with a one-digit
 *  area code "+97125551234" → "+971 2 555 1234"; anything else as stored. */
export function formatPhone(stored: string): string {
  const mobile = /^\+971(5\d)(\d{3})(\d{4})$/.exec(stored);
  if (mobile) return `+971 ${mobile[1]} ${mobile[2]} ${mobile[3]}`;
  const land = /^\+971([2-9])(\d{3})(\d{4})$/.exec(stored);
  return land ? `+971 ${land[1]} ${land[2]} ${land[3]}` : stored;
}

/** The institution's number as documents print it: no key without one, so a letter's hash moves only when it prints. */
export const printedPhone = (stored: string | null) => (stored ? { phone: formatPhone(stored) } : {});

/** 15 digits → "100 0000 0000 0003"; anything else as stored. */
export const formatTrn = (trn: string) =>
  /^\d{15}$/.test(trn) ? trn.replace(/^(\d{3})(\d{4})(\d{4})(\d{4})$/, "$1 $2 $3 $4") : trn;

/** "AE070331234567890123456" → "AE07 0331 2345 6789 0123 456". */
export const formatIban = (iban: string) => iban.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

/** (10, 100) → "10% + AED 100"; (10, 0) → "10%"; (0, 100) → "AED 100"; none given → EMPTY. The text the inline builders gave. */
export const formatDiscount = (percent: number, flat: number) =>
  [percent > 0 && `${percent}%`, flat > 0 && `AED ${formatAed(flat)}`].filter(Boolean).join(" + ") || EMPTY;

/** The dashboard's "Oldest today" / "Oldest 1 day" / "Oldest 5 days" note under Awaiting approval. */
export function oldestNote(days: number): string {
  return days <= 0 ? "Oldest today" : `Oldest ${days} ${days === 1 ? "day" : "days"}`;
}

/** "Aisha Noor Khan" → "AN": what stands where a person has no photo. A roll number, "12", stays whole. */
export const initials = (name: string) =>
  /^\d+$/.test(name)
    ? name
    : name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]!.toUpperCase())
        .join("");
