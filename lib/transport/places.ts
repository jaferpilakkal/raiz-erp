// Who has a place on a bus on a day, pure (stage 3, decision 5; gaps 3 and 4). Worked out over dates, never over a
// year's id: a shared bus carries children of two institutions, whose years need not match.
import { billedMonths, bitsOf, monthAt, monthOf, type FeeYear } from "@/lib/fees/terms";

/** A place as the lists read it: `lastDay` is worked out (the year's end, or the last day of transport when earlier). */
export type Place = {
  id: string;
  enrolmentId: string;
  institutionId: string;
  position: number;
  firstDay: string;
  lastDay: string;
};

export type RideYear = FeeYear & { endDate: string };

/**
 * The day a list of this year shows: today, or the year's first day while it has not begun. In a month the year does
 * not bill it is the first day of the next billed one, when there is one (gap 4).
 */
export function listDay(year: RideYear, today: string): string {
  const day = today < year.startDate ? year.startDate : today > year.endDate ? year.endDate : today;
  const month = monthOf(day, year.startDate);
  const billed = bitsOf(billedMonths(year.termMonths));
  if (billed.includes(month)) return day;
  const next = billed.find((b) => b > month);
  return next === undefined ? day : `${monthAt(next, year.startDate)}-01`;
}

/** The first day a child placed today has the seat: not before the year, nor before the first month their bus is billed. */
export function startDay(year: RideYear, ticks: number, today: string): string {
  const [first] = bitsOf(ticks & billedMonths(year.termMonths));
  const from = first === undefined ? year.startDate : `${monthAt(first, year.startDate)}-01`;
  return [today, year.startDate, from].sort().at(-1)!;
}

const has = (p: Place, day: string) => p.firstDay <= day && day <= p.lastDay;

/** Those with a seat on a day, in pick-up order; the number shown is the place in this list. `day` may differ by institution. */
export const seatedOn = <P extends Place>(places: readonly P[], day: string | ((p: P) => string)): P[] =>
  places
    .filter((p) => has(p, typeof day === "string" ? day : day(p)))
    .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));

/** The day a place's number is read on: the list's own, or its first or last day when it is not seated then. */
export const numberDay = (p: Pick<Place, "firstDay" | "lastDay">, day: string) =>
  day < p.firstDay ? p.firstDay : day > p.lastDay ? p.lastDay : day;

/** Whether the bus comes for a seated child in the month of `day`: a skipped month keeps the seat and the number (R3). */
export const ridesOn = (year: FeeYear, ticks: number, day: string) =>
  (ticks & billedMonths(year.termMonths) & (1 << monthOf(day, year.startDate))) !== 0;

/** The most seats taken on any one day from `from` to `to`: one who leaves in November frees the seat for December. */
export function seatsTaken(places: readonly Place[], from: string, to: string): number {
  // the count can only rise on a first day, so those are the days to look at
  const days = [from, ...places.map((p) => p.firstDay).filter((d) => from < d && d <= to)];
  return Math.max(...days.map((day) => places.filter((p) => has(p, day)).length));
}

/**
 * The trip's places in their new order, with `id` as number `number` among those seated on its day. The others keep
 * their order, also those who are not seated that day.
 */
export function renumbered<P extends Place>(
  places: readonly P[],
  id: string,
  number: number,
  day: string | ((p: P) => string),
): P[] {
  const all = seatedOn(places, (p) => p.firstDay); // every place, in order
  const moved = all.find((p) => p.id === id);
  if (!moved) return all;
  // a place of the same child still to come (another area from a later month) goes along
  const own = all.filter((p) => p !== moved && p.enrolmentId === moved.enrolmentId);
  const rest = all.filter((p) => p.enrolmentId !== moved.enrolmentId);
  const seated = seatedOn(rest, day);
  const before = seated[number - 1];
  const last = seated.at(-1);
  const at = before ? rest.indexOf(before) : last ? rest.indexOf(last) + 1 : 0;
  return [...rest.slice(0, at), moved, ...own, ...rest.slice(at)];
}

/**
 * The trip's places after numbers were typed against some of them (R6), `was` being the numbers shown. Whoever's number
 * was changed takes the one typed, or the next free one when another changed child or one who skips the month has it;
 * past the end they come last. The others fill the numbers left, in the order they had. One who is not shown keeps
 * their place, and a child's other place on the trip, one still to come, goes along.
 */
export function sortedByNumbers<P extends Place>(
  places: readonly P[],
  typed: ReadonlyMap<string, number>,
  was: ReadonlyMap<string, number>,
): P[] {
  const all = seatedOn(places, (p) => p.firstDay); // every place, in order
  const shown = all.filter((p) => typed.has(p.id));
  const changed = shown
    .filter((p) => typed.get(p.id) !== was.get(p.id))
    .sort((a, b) => typed.get(a.id)! - typed.get(b.id)!);
  const order: (P | undefined)[] = shown.map(() => undefined);
  let next = 0;
  for (const [i, p] of changed.entries()) {
    const wanted = shown.filter((s) => was.get(s.id)! < typed.get(p.id)!).length;
    next = Math.max(wanted, next);
    order[Math.min(next++, shown.length - changed.length + i)] = p; // leaves room for those after
  }
  const others = shown.filter((p) => !changed.includes(p));
  const sorted = order.map((p) => p ?? others.shift()!);
  const moved = new Set(shown.map((p) => p.enrolmentId));
  const along = (p: P) => !typed.has(p.id) && moved.has(p.enrolmentId);
  let slot = 0;
  return all
    .filter((p) => !along(p))
    .flatMap((p) => {
      if (!typed.has(p.id)) return [p];
      const child = sorted[slot++]!;
      return [child, ...all.filter((o) => along(o) && o.enrolmentId === child.enrolmentId)];
    });
}
