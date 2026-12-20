// H1, HR's home page: what needs doing, who is away today, the month's salaries, and who joined and left.
import { leaveList } from "./leave";
import { needsOf } from "./needs";
import { draftOf, salaryMonths, sheetOf } from "./salaries";
import { staffList } from "./staff";

export async function hrDashboard(institutionId: string, today: string) {
  const month = today.slice(0, 7);
  const [needs, leaves, active, inactive, salaries] = await Promise.all([
    needsOf(institutionId, today),
    leaveList(institutionId, { from: today }),
    staffList(institutionId, { status: "active" }, today),
    staffList(institutionId, { status: "inactive" }, today),
    salariesNow(institutionId, today),
  ]);
  const here = active.filter((s) => s.joinedOn <= today);
  const departments = new Map<string, number>();
  for (const s of here) {
    const name = s.department ?? "No department yet"; // moved here, and HR has not completed them
    departments.set(name, (departments.get(name) ?? 0) + 1);
  }
  return {
    needs,
    away: leaves
      .filter((l) => l.from <= today && l.to >= today)
      .map((l) => ({ ...l, jobTitle: active.find((s) => s.id === l.employmentId)?.jobTitle }))
      .reverse(), // whoever has been away the longest first
    salaries,
    active: here.length,
    departments: [...departments].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)),
    joined: here.filter((s) => s.joinedOn.startsWith(month)).map((s) => ({ ...s, on: s.joinedOn })),
    left: inactive.filter((s) => s.lastDay?.startsWith(month)).map((s) => ({ ...s, on: s.lastDay! })),
  };
}

/** The month HR is working on, and the one before it: what it came to and whether it is paid. */
async function salariesNow(institutionId: string, today: string) {
  const now = today.slice(0, 7);
  const { runs, drafts } = await salaryMonths(institutionId, today);
  const run = runs.length && drafts[0] > now ? runs[0] : null; // this month is finalized already
  const month = run?.month ?? (runs.length ? drafts[0] : now);
  const before = runs.find((r) => r.month < month);
  const [rows, last] = await Promise.all([
    run ? sheetOf(run.id) : draftOf(institutionId, month),
    before ? sheetOf(before.id) : [],
  ]);
  return {
    month,
    run,
    people: rows.length,
    advances: -rows.reduce((s, r) => s + r.line.advance, 0),
    before: before && { month: before.month, paidOn: before.paidOn, net: last.reduce((s, r) => s + r.line.net, 0) },
  };
}
