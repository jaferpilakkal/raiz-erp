// One day of an institution's books as it is closed (A4): the boxes, who took what, and each document of the day.
import { and, asc, desc, eq, inArray, isNull, max, or, sql } from "drizzle-orm";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { nextDay } from "@/lib/books/dates";
import { boxRows, collectorRows, type BoxMove, type Mode } from "@/lib/books/day";
import { db, type Db, type Tx } from "@/lib/db/client";
import { ONLINE_TAKER } from "@/lib/documents/receipt";
import {
  bookAccount,
  bookEntry,
  dayClose,
  dayCloseBox,
  dayCloseCollector,
  dayCount,
  institution,
  receiptFlag,
  userProfile,
} from "@/lib/db/schema";
import type { CloseDayInput } from "@/lib/validators/books";

/** The first day still open, from the go-live day on. */
export async function firstOpenDay(q: Db | Tx, institutionId: string, goLive: string): Promise<string> {
  const [{ day }] = await q
    .select({ day: max(dayClose.day) })
    .from(dayClose)
    .where(eq(dayClose.institutionId, institutionId));
  return day ? nextDay(day) : goLive;
}

/**
 * The first day from `from`, the first still open, to `to` with something to count or tick, on which money moved in the
 * bank, or whose count waits for the super admin: somebody closes it. The others close by themselves with the next.
 */
export async function firstBusyDay(q: Db | Tx, institutionId: string, from: string, to: string) {
  const [row] = await q.execute<{ day: string | null }>(sql`
    select least((
      select min(e.entry_date) from book_entry e
      where e.institution_id = ${institutionId} and e.entry_date between ${from} and ${to}
        and (e.kind in ('fee', 'refund', 'fee_cancel') or exists (
          select 1 from book_line l where l.entry_id = e.id and book_line_moves(e.id, l.account_id, l.item_id)))
    ), (
      select min(c.day) from day_count c where c.institution_id = ${institutionId} and c.day between ${from} and ${to}
    ))::text as day`);
  return row.day;
}

export type Box = { id: string; name: string; rows: { label: string; fils: number }[]; shouldHold: number };
/**
 * Every cash and petty-cash box in use, or the ones a closed day `counted`: what it held in the morning, what came and
 * went, what it should hold.
 */
export async function boxesOf(q: Db | Tx, institutionId: string, day: string, counted?: string[]): Promise<Box[]> {
  const boxes = await q.execute<{ id: string; name: string; active: boolean; morning: string | null }>(sql`
    select a.id, a.name, a.is_active as active, (
      select sum(l.amount_fils) from book_line l join book_entry e on e.id = l.entry_id
      where l.account_id = a.id and e.entry_date < ${day}) as morning
    from book_account a where a.institution_id = ${institutionId} and a.type in ('cash', 'petty_cash')
    order by a.sort, a.created_at`);
  type Move = { box: string; fils: string } & Omit<BoxMove, "fils">;
  const moves = await q.execute<Move>(sql`
    select l.account_id as box, e.kind, e.what, l.amount_fils as fils, (
      select coalesce(p.name, s.full_name) from book_party p left join staff_member s on s.id = p.staff_id
      where p.id = e.party_id) as who, (
      select oa.name from book_line o join book_account oa on oa.id = o.account_id
      where o.entry_id = e.id and o.account_id <> l.account_id order by abs(o.amount_fils) desc limit 1) as other
    from book_line l join book_entry e on e.id = l.entry_id join book_account a on a.id = l.account_id
    where a.institution_id = ${institutionId} and a.type in ('cash', 'petty_cash') and e.entry_date = ${day}
      and e.kind <> 'cash_difference'
    order by e.created_at`);
  return boxes.flatMap((b) => {
    const own = moves.filter((m) => m.box === b.id).map((m): BoxMove => ({ ...m, fils: Number(m.fils) }));
    const morning = Number(b.morning ?? 0);
    if (counted ? !counted.includes(b.id) : !b.active && !morning && !own.length) return [];
    const rows = boxRows(morning, own);
    return [{ id: b.id, name: b.name, rows, shouldHold: rows.reduce((sum, r) => sum + r.fils, 0) }];
  });
}

export type DayDocument = {
  /** Its entry's id. */
  id: string;
  kind: "fee" | "refund" | "fee_cancel";
  no: string;
  student: string;
  collectorId: string;
  collector: string;
  mode: Mode;
  /** The accounts the money is in now; `unplaced` is its To check item, while the account is not chosen. */
  places: string[];
  unplaced: string | null;
  fils: number;
  /** A receipt cancelled again on its own day: nobody hands it over. */
  undone: boolean;
  flag: { id: string; note: string; settledNote: string | null } | null;
};
/** Each payment, refund and cancelled receipt that counts on the day. Who took or gave the money saved its entry. */
export async function dayDocuments(q: Db | Tx, institutionId: string, day: string): Promise<DayDocument[]> {
  const rows = await q.execute<
    Omit<DayDocument, "flag" | "fils"> & { aed: number; flag: string | null; note: string; settledNote: string | null }
  >(sql`
    select e.id, e.kind, e.what as no, s.full_name as student,
      coalesce(u.user_id::text, 'link') as "collectorId", coalesce(u.full_name, ${ONLINE_TAKER}) as collector,
      coalesce(p.mode, r.mode) as mode, coalesce(p.amount, r.amount) * (case e.kind when 'fee' then 1 else -1 end) as aed,
      coalesce(m.places, '{}') as places, c.id as unplaced,
      e.kind = 'fee' and exists (
        select 1 from book_entry x where x.payment_id = p.id and x.kind = 'fee_cancel' and x.entry_date = ${day}) as undone,
      f.id as flag, f.note, f.settled_note as "settledNote"
    from book_entry e
      left join payment p on p.id = e.payment_id left join refund r on r.id = e.refund_id
      join enrolment en on en.id = coalesce(p.enrolment_id, r.enrolment_id) join student s on s.id = en.student_id
      left join user_profile u on u.user_id = e.created_by -- none for a fee paid online
      left join receipt_flag f on f.entry_id = e.id
      left join lateral (
        select array_agg(t.name order by t.sort) as places from (
          select a.name, a.sort from book_line l
            join book_entry x on x.id = l.entry_id join book_account a on a.id = l.account_id
          where a.type in ('cash', 'bank', 'petty_cash', 'waiting', 'to_check')
            and case when e.kind = 'fee_cancel' then x.id = e.id
              else x.kind <> 'fee_cancel' and (x.payment_id = e.payment_id or x.refund_id = e.refund_id) end
          group by a.id having sum(l.amount_fils) <> 0) t) m on true
      left join lateral (
        select i.id from book_item i join book_account a on a.id = i.account_id and a.key = 'to_check'
        where e.kind <> 'fee_cancel' and (i.payment_id = e.payment_id or i.refund_id = e.refund_id)
          and (select sum(l.amount_fils) from book_line l where l.item_id = i.id) <> 0 limit 1) c on true
    where e.institution_id = ${institutionId} and e.entry_date = ${day} and e.kind in ('fee', 'refund', 'fee_cancel')
    order by e.created_at, e.id`);
  return rows.map(({ aed, flag, note, settledNote, ...d }) => ({
    ...d,
    fils: aed * 100,
    flag: flag ? { id: flag, note, settledNote } : null,
  }));
}

export const receiptsOf = (documents: DayDocument[]) =>
  collectorRows(documents.filter((d) => d.kind === "fee" && !d.undone));

/** The counts sent to the super admin: of each day still open the newest, as it was typed. */
export async function waitingCounts(q: Db | Tx, institutionId: string) {
  const sent = await q
    .selectDistinctOn([dayCount.day], {
      id: dayCount.id,
      day: dayCount.day,
      input: sql<CloseDayInput>`${dayCount.counted}`,
      sentAt: dayCount.sentAt,
      sentBy: userProfile.fullName,
    })
    .from(dayCount)
    .innerJoin(userProfile, eq(userProfile.userId, dayCount.sentBy))
    .leftJoin(dayClose, and(eq(dayClose.institutionId, dayCount.institutionId), eq(dayClose.day, dayCount.day)))
    .where(and(eq(dayCount.institutionId, institutionId), isNull(dayClose.id)))
    .orderBy(dayCount.day, desc(dayCount.sentAt));
  if (!sent.length) return [];
  const boxes = await q
    .select({ id: bookAccount.id, name: bookAccount.name })
    .from(bookAccount)
    .where(and(eq(bookAccount.institutionId, institutionId), inArray(bookAccount.type, ["cash", "petty_cash"])))
    .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt));
  return sent.map((s) => ({
    ...s,
    differences: boxes.flatMap(({ id, name }) => {
      const c = s.input.box[id];
      return c && c.counted !== c.shown ? [{ box: name, fils: c.counted - c.shown }] : [];
    }),
  }));
}
export type WaitingCount = Awaited<ReturnType<typeof waitingCounts>>[number];

/** The page of one day: today when nothing waits, else the first day to close unless another is asked for. */
export async function dayPage(institutionId: string, goLive: string, today: string, asked?: string) {
  const q = db();
  const open = await firstOpenDay(q, institutionId, goLive);
  const busy = open > today ? null : await firstBusyDay(q, institutionId, open, today);
  const wanted = asked ?? busy ?? today;
  const day = wanted < goLive ? goLive : wanted > today ? today : wanted;
  const [closed = null] = await q
    .select({ id: dayClose.id, at: dayClose.closedAt, by: userProfile.fullName })
    .from(dayClose)
    .innerJoin(userProfile, eq(userProfile.userId, dayClose.closedBy))
    .where(and(eq(dayClose.institutionId, institutionId), eq(dayClose.day, day)));
  const [counts, handed] = closed
    ? await Promise.all([
        q.select().from(dayCloseBox).where(eq(dayCloseBox.dayCloseId, closed.id)),
        q.select().from(dayCloseCollector).where(eq(dayCloseCollector.dayCloseId, closed.id)),
      ])
    : [[], []];
  const [boxes, documents, counted, places] = await Promise.all([
    boxesOf(q, institutionId, day, closed ? counts.map((c) => c.accountId) : undefined),
    dayDocuments(q, institutionId, day),
    closed ? [] : waitingCounts(q, institutionId),
    q
      .select({ value: bookAccount.id, label: bookAccount.name })
      .from(bookAccount)
      .where(
        and(
          eq(bookAccount.institutionId, institutionId),
          eq(bookAccount.isActive, true),
          inArray(bookAccount.type, ["cash", "bank"]),
        ),
      )
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
  ]);
  return {
    day,
    /** An earlier day that has to be closed first. */
    before: busy && busy < day ? busy : null,
    closed,
    /** The count that waits for the super admin. */
    count: counted.find((c) => c.day === day) ?? null,
    boxes: boxes.map((b) => {
      const c = counts.find((x) => x.accountId === b.id);
      return { ...b, counted: c?.countedFils ?? null, reason: c?.reason ?? null };
    }),
    collectors: receiptsOf(documents).map((c) => ({
      ...c,
      handed: handed.find((h) => h.userId === c.collectorId && h.mode === c.mode)?.handedFils ?? null,
    })),
    documents,
    places,
  };
}
export type DayPage = Awaited<ReturnType<typeof dayPage>>;

/**
 * The flags still open that concern the user: all of the books they may use, and where they see Payments their own. A
 * fee paid online was taken by nobody: whoever may collect there sees it.
 */
export async function openFlags(user: AuthUser) {
  const books = institutionsFor(user, "accounts.use");
  const log = institutionsFor(user, "payment.log");
  const collect = institutionsFor(user, "fee.collect");
  return db()
    .select({
      id: receiptFlag.id,
      note: receiptFlag.note,
      kind: bookEntry.kind,
      no: bookEntry.what,
      day: bookEntry.entryDate,
      collector: sql<string>`coalesce(${userProfile.fullName}, ${ONLINE_TAKER})`,
      institution: institution.name,
      institutionId: institution.id,
    })
    .from(receiptFlag)
    .innerJoin(bookEntry, eq(bookEntry.id, receiptFlag.entryId))
    .innerJoin(institution, eq(institution.id, receiptFlag.institutionId))
    .leftJoin(userProfile, eq(userProfile.userId, bookEntry.createdBy))
    .where(
      and(
        isNull(receiptFlag.settledAt),
        books === null || log === null || collect === null
          ? undefined
          : or(
              inArray(receiptFlag.institutionId, [...books]),
              and(eq(bookEntry.createdBy, user.id), inArray(receiptFlag.institutionId, [...log])),
              and(isNull(bookEntry.createdBy), inArray(receiptFlag.institutionId, [...collect])),
            ),
      ),
    )
    .orderBy(asc(bookEntry.entryDate), asc(receiptFlag.flaggedAt));
}
export type OpenFlag = Awaited<ReturnType<typeof openFlags>>[number];
