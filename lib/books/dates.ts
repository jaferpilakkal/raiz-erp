export function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The first day of the financial year a day is in: 1 April (remaining-portals §2.11). */
export const yearStart = (day: string) => `${Number(day.slice(0, 4)) - (day.slice(5) < "04-01" ? 1 : 0)}-04-01`;

/**
 * The day something Raiz posts by itself counts on (plan M17, decision 4): its own day while that is open, else today,
 * marked late; tomorrow when today is closed too. Days close in order, so `closedTo`, the last closed day, says it all.
 */
export function countsOn(own: string, today: string, closedTo: string | null): { date: string; late: boolean } {
  if (!closedTo || own > closedTo) return { date: own, late: false };
  return { date: today > closedTo ? today : nextDay(closedTo), late: true };
}
