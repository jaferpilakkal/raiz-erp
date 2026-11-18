// Which backup copies to delete (docs/plans/M9.md § M9b, decision 3): keep the 14 newest days and the 8 newest
// Sundays, delete the rest. Names are `raiz-YYYY-MM-DD.tar.gpg` (the Abu Dhabi date of the run); anything else is
// left alone. Decided from the copies that exist, not from today, so a stopped backup never deletes the last ones.
// CLI: names on stdin, one per line; prints the names to delete.
import { pathToFileURL } from "node:url";

const NAME = /^raiz-(\d{4}-\d{2}-\d{2})\.tar\.gpg$/;
export const KEEP_DAILY = 14;
export const KEEP_WEEKLY = 8;

export function backupsToDelete(names: string[]): string[] {
  const dated = names
    .map((n) => ({ n, d: NAME.exec(n)?.[1] }))
    .filter((x): x is { n: string; d: string } => !!x.d)
    .sort((a, b) => b.d.localeCompare(a.d));
  const sundays = dated.filter((x) => new Date(`${x.d}T00:00:00Z`).getUTCDay() === 0);
  const keep = new Set([...dated.slice(0, KEEP_DAILY), ...sundays.slice(0, KEEP_WEEKLY)].map((x) => x.n));
  return dated.filter((x) => !keep.has(x.n)).map((x) => x.n);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  let input = "";
  process.stdin.on("data", (c) => (input += c));
  process.stdin.on("end", () => {
    for (const n of backupsToDelete(input.split("\n").map((l) => l.trim()))) console.log(n);
  });
}
