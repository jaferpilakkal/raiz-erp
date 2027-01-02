export function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The last day of a month written as "2027-09". */
export const monthEnd = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
export const nextMonth = (month: string) => nextDay(monthEnd(month)).slice(0, 7);
/** How many days there are from one day to another, both counted. */
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

/** The first day of the financial year a day is in; `month` is the one it starts in, April unless Setup says another. */
export function yearStart(day: string, month = 4): string {
  const first = `-${String(month).padStart(2, "0")}-01`;
  return `${Number(day.slice(0, 4)) - (day.slice(4) < first ? 1 : 0)}${first}`;
}

/** What the financial year a day is in is called: "2027–2028", or "2027" where it is the calendar's. */
export function yearName(day: string, month = 4): string {
  const first = Number(yearStart(day, month).slice(0, 4));
  return month === 1 ? `${first}` : `${first}–${first + 1}`;
}

/**
 * The day something Raiz posts by itself counts on (plan M17, decision 4): its own day while that is open, else today,
 * marked late; tomorrow when today is closed too. Days close in order, so `closedTo`, the last closed day, says it all.
 */
export function countsOn(own: string, today: string, closedTo: string | null): { date: string; late: boolean } {
  if (!closedTo || own > closedTo) return { date: own, late: false };
  return { date: today > closedTo ? today : nextDay(closedTo), late: true };
}
