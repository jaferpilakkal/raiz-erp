// Every save of the books and of HR runs here: one transaction with the actor set, its refusals answered in sentences.
import { seenOf } from "@/lib/books/seen";
import type { Tx } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";
import { formatDate } from "@/lib/format";
import { pgError } from "@/lib/workflows/form";

export type Refusal = { ok: false; error: { code: string; message: string } };
export type BooksResult = { ok: true } | Refusal;
export const done: BooksResult = { ok: true };
export const fail = (code: string, message: string): Refusal => ({ ok: false, error: { code, message } });

/** The refusal when one of the form's rows, locked by now, is no longer what the form was opened with. */
export function changedSince(
  own: Parameters<typeof seenOf>[0],
  { name, seen }: { name: Record<string, string>; seen: string },
) {
  const shown = own.filter((r) => name[r.id]);
  if (!shown.length || seenOf(shown) === seen) return null;
  return fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
}

/** Thrown inside a save where there is nothing to return: answered as a refusal too. */
export class Refused extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** The rules the database keeps (`supabase/migrations/…_m17_books.sql`), in the words of whoever runs into one. */
const REFUSALS: Record<string, string> = {
  books_not_started: "Accounts has not started here yet. The super admin starts it in Setup & categories.",
  books_before_go_live: "That date is before Accounts started.",
  books_month_closed: "That month is closed. Use a date in an open month.",
  books_match_finished: "That month is matched already. Reload the page.",
  vat_settled_month_once: "One of those months is settled already. Reload the page.",
  books_item_passed: "That is more than is still open. Somebody may have entered it already: look again.",
};

/** One of the rules above, met before the database does. */
export const refused = (code: keyof typeof REFUSALS) => fail(code, REFUSALS[code]);

export async function run(
  actorId: string,
  reason: string,
  fn: (tx: Tx) => Promise<BooksResult>,
  refusals: Record<string, string> = {},
): Promise<BooksResult> {
  try {
    return await withActor(actorId, reason, async (tx) => {
      const r = await fn(tx);
      if (!r.ok) throw new Refused(r.error.code, r.error.message); // a refusal undoes what was written before it
      return r;
    });
  } catch (e) {
    if (e instanceof Refused) return fail(e.code, e.message);
    const { code, constraint } = pgError(e);
    const { message, detail } = (e as { cause?: Error & { detail?: string } }).cause ?? {};
    const raised = String(message ?? "");
    if (raised === "books_day_closed") return fail("day_closed", `${formatDate(detail!)} is closed`);
    const words = { ...REFUSALS, ...refusals };
    const known = Object.keys(words).find((k) => k === constraint || k === raised);
    if (known) return fail(known, words[known]);
    if (code === "40001" || code === "40P01") return fail("busy", "Someone else saved at the same moment. Try again.");
    throw e;
  }
}
