// Paying online in the tests of stage 4's PR 6: made-up Nomod settings, a stand-in that answers its two calls, webhooks
// signed as Svix signs them, and what an institution's money looks like afterwards. Nomod is never called.
// Imported first by each file (its settings come from `./online-env`).
import { API, secretOf } from "./online-env";
import { createHmac, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { books, institution, onlinePayment, payment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { RLC, RZG } from "./forms";
import { SUPER } from "./books";

/** The day every payment of these tests is made on: two terms have begun. */
export const NOW = new Date("2027-10-25T10:00:00+04:00");

export type Checkout = {
  id: string;
  body: { reference_id: string; amount: string; success_url: string; cancelled_url: string };
  key: string;
  status: string;
  charges: { id: string; amount: number; status: string; payment_time?: string }[];
};
export const checkouts: Checkout[] = [];
export const nomod = {
  down: false,
  calls: 0,
  /** The checkouts asked about, in order. */
  asked: [] as string[],
  /** Runs once a checkout is made and before its id reaches Raiz. */
  onCreate: null as ((c: Checkout) => Promise<unknown>) | null,
};

const real = globalThis.fetch;
vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
  const at = String(url instanceof Request ? url.url : url);
  if (!at.startsWith(API)) return real(url, init);
  nomod.calls++;
  if (nomod.down) throw new Error("no route to Nomod");
  const key = (init?.headers as Record<string, string>)["X-API-KEY"]!;
  if (init?.method === "POST") {
    const id = randomUUID();
    checkouts.push({ id, body: JSON.parse(init.body as string), key, status: "created", charges: [] });
    await nomod.onCreate?.(checkouts.at(-1)!);
    return Response.json({ id, url: `http://127.0.0.1:1/pay/${id}` });
  }
  nomod.asked.push(at.split("/").at(-1)!);
  const c = checkouts.find((x) => at.endsWith(`/checkout/${x.id}`));
  if (!c) return new Response("{}", { status: 404 });
  const { reference_id, amount } = c.body;
  return Response.json({
    id: c.id,
    status: c.status,
    amount: Number(amount),
    currency: "AED",
    reference_id,
    charges: c.charges,
  });
});

/** The newest checkout made for this online payment. */
export const checkoutOf = (paymentId: string) => checkouts.findLast((c) => c.body.reference_id === paymentId)!;

/** A "charge.completed" as Nomod documents it. */
export function event(
  amount: string,
  reference: string | null,
  over: { charge?: string; event?: string; fee?: string | null; currency?: string } = {},
) {
  const charge = over.charge ?? `ch_${randomUUID().replaceAll("-", "")}`;
  return {
    event_id: over.event ?? `evt_${randomUUID()}`,
    object_id: charge,
    type: "charge.completed",
    data: {
      id: charge,
      reference_id: reference,
      status: "paid",
      total: amount,
      fee: over.fee === undefined ? "8.584" : over.fee,
      fee_tax: "0.409",
      currency: over.currency ?? "AED",
      customer: { email: "never-kept@example.com" },
    },
  };
}

const route = () => import("@/app/api/nomod/[institution]/route");

/** The webhook as Nomod calls it, signed with the institution's secret (or another's); the status it answers. */
export async function webhook(
  body: unknown,
  { to = "rlc", as = to.toUpperCase(), raw }: { to?: string; as?: string; raw?: string } = {},
) {
  const text = raw ?? JSON.stringify(body);
  const id = `msg_${randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Buffer.from(secretOf(as).slice(6), "base64"))
    .update(`${id}.${ts}.${text}`)
    .digest("base64");
  const req = new NextRequest(`http://localhost/api/nomod/${to}`, {
    method: "POST",
    headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${signature}` },
    body: text,
  });
  const res = await (await route()).POST(req, { params: Promise.resolve({ institution: to }) });
  return res.status;
}

export const online = async (id: string) =>
  (await db().select().from(onlinePayment).where(eq(onlinePayment.id, id)))[0]!;
export const receiptsMade = (id: string) =>
  db().select().from(payment).where(eq(payment.onlinePaymentId, id)).orderBy(payment.receiptNo);

/** How many rows of everything paying online writes, to see that nothing was written. */
export async function counts() {
  const [c] = await db().execute<Record<string, number>>(sql`select
    (select count(*) from online_payment)::int as online, (select count(*) from nomod_event)::int as events,
    (select count(*) from payment)::int as payments, (select count(*) from term_entry)::int as entries,
    (select count(*) from book_entry)::int as books`);
  return c!;
}

/** Every child's terms hold what their money says, and both institutions' books balance. */
export async function sound() {
  const [r] = await db().execute<{ broken: number; fils: number }>(sql`select
    (select count(*) from enrolment where fee_sums_broken(id))::int as broken,
    (select coalesce(sum(amount_fils), 0) from book_line)::int as fils`);
  expect(r).toEqual({ broken: 0, fils: 0 });
}

/** A TRN and started books at both institutions, taken back by the function returned. */
export async function openForMoney() {
  const made: string[] = [];
  const was = await db().select({ id: institution.id, trn: institution.trn }).from(institution);
  await withActor(SUPER, "test", async (tx) => {
    for (const id of [RLC, RZG]) {
      await tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, id)); // fictional
      const [b] = await tx.select().from(books).where(eq(books.institutionId, id));
      if (!b) {
        await tx.insert(books).values({ institutionId: id, goLive: "2027-04-01", startedBy: SUPER });
        made.push(id);
      }
    }
  });
  return async () => {
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // none of these is ever deleted
      for (const id of made)
        for (const t of ["book_line", "book_entry", "book_item", "books"])
          await tx.execute(sql`delete from ${sql.identifier(t)} where institution_id = ${id}`);
    });
    for (const i of was)
      await withActor(SUPER, "test", (tx) =>
        tx.update(institution).set({ trn: i.trn }).where(eq(institution.id, i.id)),
      );
  };
}

/** Everything paying online made, gone with the triggers off; before the families' and children's own clean-up. */
export async function cleanOnline() {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`create temp table gone on commit drop as
      select id from payment where online_payment_id is not null`);
    await tx.execute(sql`delete from email_send where document_id in
      (select id from document where payment_id in (select id from gone))`);
    for (const t of ["book_line", "receipt_flag"])
      await tx.execute(
        sql`delete from ${sql.identifier(t)} where entry_id in (select id from book_entry where payment_id in (select id from gone))`,
      );
    await tx.execute(sql`delete from book_entry where payment_id in (select id from gone)`);
    await tx.execute(sql`delete from book_item where payment_id in (select id from gone)`);
    await tx.execute(sql`delete from document_print where document_id in
      (select id from document where payment_id in (select id from gone))`);
    await tx.execute(sql`delete from document where payment_id in (select id from gone)`);
    await tx.execute(sql`delete from term_entry where payment_id in (select id from gone)`);
    await tx.execute(sql`delete from payment where id in (select id from gone)`);
    for (const t of ["online_payment_part", "online_payment", "nomod_event", "pay_link"])
      await tx.execute(sql`delete from ${sql.identifier(t)}`);
  });
}
