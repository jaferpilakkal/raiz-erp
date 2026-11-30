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

/** "2027-12-01" → "1 Dec 2027". A calendar date has no time zone, so it is read as UTC midnight. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-09-07" → "7 Sep 2027". A fixed table: the runtime's en-GB says "Sept" on one Node and "Sep" on another. */
export const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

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
