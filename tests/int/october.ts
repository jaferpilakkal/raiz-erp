import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { leaveStamp } from "@/lib/db/hr/leave";
import { salaryAdvance, staffLeave } from "@/lib/db/schema";
import { advanceInput, bonusInput, deductionInput, leaveInput, verifyInput } from "@/lib/validators/hr";
import { addLeave, verifyLeave } from "@/lib/workflows/hr/leave";
import { addAdjustments, addAdvance } from "@/lib/workflows/hr/salary";
import { SUPER } from "./books";
import { code } from "./forms";
import { testStaff } from "./staff";
import { authUserFor } from "./users";

/** Everybody on the drawing's sheet (H7), and Ibrahim, who left on 15 October (H5): basic and allowances. */
const PAY = {
  Maryam: [4500, 2500],
  Ahmed: [3600, 1900],
  Omar: [3400, 1600],
  Sara: [3600, 1400],
  Salma: [3400, 1600],
  Yusuf: [3200, 1300],
  Noor: [3200, 1300],
  Bilal: [3000, 1500],
  Rana: [3500, 1500],
  Lina: [3200, 1300],
  Hana: [2800, 1200],
  Khadija: [2200, 1300],
  Ibrahim: [2200, 1300],
} as const satisfies Record<string, readonly [number, number]>;
export type Name = keyof typeof PAY;
export type Staff = Record<Name, string>;

export async function octoberStaff(institutionId: string): Promise<Staff> {
  const ids = {} as Staff;
  for (const [n, [basic, rest]] of Object.entries(PAY) as [Name, readonly [number, number]][])
    ids[n] = await testStaff(
      institutionId,
      {
        fullName: `${n} Example`,
        ministryNo: n === "Khadija" ? null : `1234567890${String(Object.keys(ids).length).padStart(4, "0")}`,
        joinedOn: n === "Khadija" ? "2027-10-18" : "2025-01-15",
        ...(n === "Ibrahim" && { lastDay: "2027-10-15", leavingReason: "resigned" as const, isActive: false }),
      },
      [basic, rest],
    );
  return ids;
}

/** A leave entered and, with a decision, verified. Its id. */
export async function leaveTaken(
  institutionId: string,
  employmentId: string,
  from: string,
  values: object = {},
  decision?: object,
) {
  // prettier-ignore
  const add = leaveInput.parse({ employmentId, length: "days", from, to: from, ...values });
  if (code(await addLeave(authUserFor(SUPER, "hr", institutionId), add)) !== "ok") throw new Error(`leave ${from}`);
  const [l] = await db().select().from(staffLeave).where(and(eq(staffLeave.employmentId, employmentId), eq(staffLeave.fromDate, from))); // prettier-ignore
  if (decision) {
    const r = await verifyLeave(SUPER, l.id, verifyInput.parse({ seen: leaveStamp(l), ...decision }));
    if (!r.ok) throw new Error(r.error.message);
  }
  return l.id;
}
export const unpaid = (unpaidFrom: string) => ({ decision: "unpaid", unpaidFrom });

/** An advance as HR adds it; not paid out yet. */
export async function advance(
  institutionId: string,
  employmentId: string,
  amount: string,
  months: number,
  first: string,
) {
  const r = await addAdvance(SUPER, advanceInput.parse({ institutionId, employmentId, amount, months, first }));
  if (!r.ok) throw new Error(r.error.message);
  const [a] = await db().select().from(salaryAdvance).where(eq(salaryAdvance.employmentId, employmentId));
  return a.id;
}

/** What HR enters in October: the open day's bonus, a lost card, the leaves and Omar's advance. Yusuf's is September's. */
export async function octoberEntries(institutionId: string, s: Staff) {
  const month = { institutionId, month: "2027-10" };
  const who = Object.fromEntries([s.Ahmed, s.Sara, s.Salma].map((id) => [id, { ok: "on", amount: "300" }]));
  for (const input of [
    bonusInput.parse({ ...month, what: "Open day", who }),
    deductionInput.parse({ ...month, employmentId: s.Hana, amount: "50", what: "Lost entry card" }),
  ]) {
    const r = await addAdjustments(SUPER, input);
    if (!r.ok) throw new Error(r.error.message);
  }
  await leaveTaken(institutionId, s.Salma, "2027-10-12", {}, unpaid("allowances"));
  await leaveTaken(institutionId, s.Noor, "2027-10-21", { to: "2027-10-22" });
  await leaveTaken(institutionId, s.Bilal, "2027-10-06", { length: "half" }, unpaid("basic"));
  await leaveTaken(institutionId, s.Ibrahim, "2027-10-05", {}, unpaid("basic"));
  return advance(institutionId, s.Omar, "800", 1, "2027-10");
}
