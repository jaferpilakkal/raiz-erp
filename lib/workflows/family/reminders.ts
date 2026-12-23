// The reminder on the 28th (P9, P13; gap 16), a job with runs of its own: from the 28th to the month's last day each
// family that owes something up to the end of the month gets one mail for all its children. What went is on
// `email_send`, so a missed, repeated or overlapping run sends it once; a family that has paid since the last run gets none.
import { remindable, type Remindable } from "@/lib/db/family/reminders";
import { paysOnline } from "@/lib/db/online";
import { emailOn, withMailbox } from "@/lib/email/mailer";
import { message } from "@/lib/email/messages";
import { siteUrl } from "@/lib/env";
import { andList } from "@/lib/families/labels";
import { formatMoney, MONTH_NAMES } from "@/lib/format";
import { sendMonthReminder } from "@/lib/workflows/email";

const FROM_DAY = 28;
/** Inside the request's 300 s; the next run carries on with the rest. */
const FOR_MS = 240_000;
/** A bad address costs its family alone; this many refused one after the other says the mailbox takes nothing. */
const REFUSALS = 3;

const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);

/** P9's mail: who is to pay what to which institution, the one owed most first and signing it. */
function reminder(f: Remindable, month: string, online: Set<string>) {
  const schools = [...Map.groupBy(f.lines, (l) => l.institutionId).values()]
    .map((lines) => lines.sort((a, b) => a.name.localeCompare(b.name)))
    .sort((a, b) => sum(b) - sum(a) || a[0]!.institution.localeCompare(b[0]!.institution));
  const [first] = schools[0]!;
  const what = schools.map(
    (lines) => `${andList(lines.map((l) => `${l.name} ${formatMoney(l.amount)}`))} to ${lines[0]!.institution}`,
  );
  return {
    fromName: first!.institution,
    ...message("month_reminder", {
      institution: first!.institution,
      phone: first!.phone,
      contact: f.contact,
      month,
      amount: sum(f.lines),
      lines: [
        `To pay by the end of ${month}: ${what.join(", ")}.`,
        ...(f.pending > 0
          ? [`All that is pending${f.term ? ` for Term ${f.term}` : ""}: ${formatMoney(f.pending)}.`]
          : []),
      ],
      link: f.hasLogin ? `${siteUrl()}/family/sign-in?to=fees` : undefined,
      online: f.lines.some((l) => online.has(l.institutionId)),
    }),
  };
}

/**
 * Sends what is due on this day in Dubai and returns how many families it mailed. Three families refused in a row end
 * the run, as does the time.
 */
export async function sendMonthReminders(day: string, forMs = FOR_MS): Promise<number> {
  if (Number(day.slice(8)) < FROM_DAY || !emailOn()) return 0;
  const until = Date.now() + forMs;
  const families = await remindable(day);
  if (!families.length) return 0;
  const online = await paysOnline([...new Set(families.flatMap((f) => f.lines.map((l) => l.institutionId)))]);
  const month = MONTH_NAMES[Number(day.slice(5, 7)) - 1]!;
  return (
    (await withMailbox(async (send) => {
      let sent = 0;
      let refusals = 0;
      for (const f of families) {
        if (Date.now() >= until) break;
        const mail = { familyId: f.familyId, month: `${day.slice(0, 7)}-01`, to: f.to, ...reminder(f, month, online) };
        if (await sendMonthReminder(send, mail)) {
          sent++;
          refusals = 0;
        } else if (++refusals === REFUSALS) break;
      }
      return sent;
    })) ?? 0
  );
}
