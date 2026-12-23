// Nomod's hosted checkout and its webhook, one account for each institution. Server only, no database. What is known of
// Nomod is what nomod.com/docs said on 23 Dec 2026: nothing here reads a field or a status it does not name, except the
// paid time, which the docs do not name.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env, type Env } from "@/lib/env";

const BASE = "https://api.nomod.com/v1";
const TIMEOUT_MS = 10_000;
/** A signature older or newer than this is refused. */
const TOLERANCE_S = 300;

export type Nomod = { key: string; secret: string; api: string };

/** The stand-in of a test: an address of this machine only, and never on Vercel, so a key cannot be sent elsewhere. */
function standIn(url: string | undefined): string | undefined {
  if (!url || process.env.VERCEL) return;
  const { hostname } = new URL(url);
  return hostname === "127.0.0.1" || hostname === "localhost" ? url.replace(/\/+$/, "") : undefined;
}

/** The institution's account; null unless both its key and its webhook secret are set. */
export function nomodOf(shortCode: string, e: Partial<Env> = env()): Nomod | null {
  const set = e as Record<string, string | undefined>;
  // spaces pasted around one are dropped; one with a space or a line break inside is not used, since fetch would quote
  // it in its error
  const [key, secret] = [set[`NOMOD_KEY_${shortCode}`], set[`NOMOD_WEBHOOK_SECRET_${shortCode}`]].map((v) => {
    const value = v?.trim();
    return value && !/\s/.test(value) ? value : null;
  });
  return key && secret ? { key, secret, api: standIn(e.NOMOD_API_URL) ?? BASE } : null;
}

/**
 * Nomod's dirhams ("241.416", "1800.00", 1800.5) as whole fils, by their digits: no float arithmetic. A third decimal
 * that is not 0 is refused, or with `round` rounds the fils half up (a fee has one, an amount paid never).
 */
export function filsOf(value: string | number, round = false): number {
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(String(value));
  if (!m) throw new Error("Not an amount");
  const [, whole, decimals = ""] = m;
  const d = decimals.padEnd(3, "0");
  if (!round && /[^0]/.test(d.slice(2))) throw new Error("An amount with part of a fils");
  return Number(whole) * 100 + Number(d.slice(0, 2)) + (round && d[2]! >= "5" ? 1 : 0);
}

const money = z.union([z.string(), z.number()]);

async function call(nomod: Pick<Nomod, "key" | "api">, path: string, init: RequestInit = {}) {
  const res = await fetch(`${nomod.api}${path}`, {
    ...init,
    headers: { "X-API-KEY": nomod.key, "content-type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error", // the key never follows a redirect
    cache: "no-store",
  });
  // the status only: a reply may hold a payer's details
  if (!res.ok) throw new Error(`Nomod answered ${res.status}`);
  return res.json();
}

/** Where a payer may be sent: Nomod's own pages, or those of the test's stand-in. */
function checkoutUrl(url: string, api: string): string {
  const u = new URL(url);
  const nomod = u.protocol === "https:" && (u.hostname === "nomod.com" || u.hostname.endsWith(".nomod.com"));
  if (!nomod && !(api !== BASE && u.origin === new URL(api).origin)) throw new Error("Not a Nomod address");
  return url;
}

/**
 * A checkout for one amount. `reference` is Raiz's own id of the payment; no name, email or phone of anybody goes with
 * it. Throws when Nomod cannot be reached or its answer is not a checkout on its own pages.
 */
export async function createCheckout(
  nomod: Nomod,
  p: {
    reference: string;
    amountFils: number;
    institution: string;
    back: { success: string; failure: string; cancelled: string };
  },
): Promise<{ id: string; url: string }> {
  const amount = (p.amountFils / 100).toFixed(2); // whole dirhams as asked, so exact
  const zero = "0.00";
  const reply = await call(nomod, "/checkout", {
    method: "POST",
    body: JSON.stringify({
      reference_id: p.reference,
      amount,
      currency: "AED",
      items: [
        {
          item_id: "fees",
          name: `School fees, ${p.institution}`,
          quantity: 1,
          unit_amount: amount,
          discount_type: "flat",
          discount_amount: zero,
          total_amount: amount,
          net_amount: amount,
        },
      ],
      success_url: p.back.success,
      failure_url: p.back.failure,
      cancelled_url: p.back.cancelled,
    }),
  });
  const { id, url } = z.object({ id: z.string().min(1).max(100), url: z.string() }).parse(reply);
  return { id, url: checkoutUrl(url, nomod.api) };
}

/** Nomod's time of a payment; null when it names none that can be read. */
function timeOf(value: string | null | undefined): Date | null {
  const at = new Date(value ?? Number.NaN);
  return Number.isNaN(at.getTime()) ? null : at;
}

const checkoutReply = z.object({
  status: z.string(),
  amount: money,
  currency: z.string(),
  reference_id: z.string().nullish(),
  charges: z
    .array(
      z.object({
        id: z.string(),
        amount: money.nullish(),
        status: z.string().nullish(),
        payment_time: z.string().nullish(),
      }),
    )
    .nullish()
    .transform((c) => c ?? []),
});

/**
 * How a checkout of ours stands. `charge` is the one that paid it, when that is plain: the only one, or the only one
 * whose status reads as success. The docs do not list a charge's statuses, so in any other case it is left unnamed and
 * the webhook names it (no receipt is made without it).
 */
export async function getCheckout(nomod: Nomod, id: string) {
  const r = checkoutReply.parse(await call(nomod, `/checkout/${encodeURIComponent(id)}`));
  const succeeded = r.charges.filter((c) => /^(paid|succe|captured|complete)/i.test(c.status ?? ""));
  const charge = r.charges.length === 1 ? r.charges[0]! : succeeded.length === 1 ? succeeded[0]! : null;
  return {
    paid: r.status === "paid",
    /** "expired" or "cancelled": nothing will be paid on it any more. */
    closed: r.status === "expired" || r.status === "cancelled" ? r.status : null,
    reference: r.reference_id ?? null,
    currency: r.currency,
    amountFils: filsOf(charge?.amount ?? r.amount, r.currency !== "AED"),
    chargeId: charge?.id ?? null,
    paidAt: timeOf(charge?.payment_time),
  };
}

/**
 * Svix's signature of a webhook: HMAC-SHA256 over "id.timestamp.body" with the secret's bytes, constant time, any one
 * of the signatures sent (two while a secret rotates), and not older or newer than five minutes.
 */
export function verify(secret: string, headers: Headers, body: Buffer, now = new Date()): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const sent = headers.get("svix-signature");
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (!id || !timestamp || !sent || !key.length || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > TOLERANCE_S) return false;
  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), body]);
  const expected = createHmac("sha256", key).update(signed).digest();
  return sent.split(" ").some((part) => {
    const [version, value] = part.split(",");
    const given = Buffer.from(value ?? "", "base64");
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

const chargeEvent = z.object({
  event_id: z.string().min(1).max(200),
  type: z.literal("charge.completed"),
  data: z.object({
    id: z.string().min(1).max(200),
    reference_id: z.string().nullish(),
    total: money,
    fee: money.nullish(),
    currency: z.string().min(1).max(10),
    payment_time: z.string().nullish(),
    created_at: z.string().nullish(),
  }),
});

export type Charge = {
  eventId: string;
  chargeId: string;
  /** Raiz's id of the payment, when the checkout was made by Raiz. */
  reference: string | null;
  amountFils: number;
  currency: string;
  feeFils: number | null;
  netFils: number | null;
  /** Null when Nomod names no time. */
  paidAt: Date | null;
};

/** What a "charge.completed" says. Throws on anything it cannot read: the webhook then answers 500 and Nomod retries. */
export function chargeOf(event: unknown): Charge {
  const { event_id, data } = chargeEvent.parse(event);
  // another currency (some have three decimals) is rounded: it waits for a person either way, and must not be lost
  const amountFils = filsOf(data.total, data.currency !== "AED");
  // Nomod's fee_tax is inside its fee, so net is what is left of the total
  const feeFils = data.fee === null || data.fee === undefined ? null : filsOf(data.fee, true);
  return {
    eventId: event_id,
    chargeId: data.id,
    reference: data.reference_id ?? null,
    amountFils,
    currency: data.currency,
    feeFils,
    netFils: feeFils === null ? null : amountFils - feeFils,
    paidAt: timeOf(data.payment_time ?? data.created_at),
  };
}
