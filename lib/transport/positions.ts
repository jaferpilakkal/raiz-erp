// What the tracking phone sends, and what the screens say of it, pure (stage 3, decision 12; R6, R10). The phone runs
// Traccar Client: 10.x posts a form (`id`, `lat`, `lon`, `timestamp` in seconds), 9.x JSON; a query string is its
// OsmAnd protocol too. One position in each request.
import { z } from "zod";

/** How far back a position is taken, and kept. */
export const KEPT_DAYS = 30;
/** A phone's clock may run this far ahead. */
const AHEAD_MS = 2 * 60_000;

export type Position = { at: Date; lat: number; lng: number };
/** `position` is null for a message that is well formed and leaves nothing to keep. */
export type Sent = { code: string; position: Position | null };

/** A number written out in full: no blank, no "0x1A", no "NaN" (which `Number` and `z.coerce` would let through). */
const written = z
  .string()
  .regex(/^-?\d+(\.\d+)?([eE]-?\d+)?$/)
  .transform(Number);
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
/** Seconds or milliseconds since 1970, or ISO 8601 with its zone. */
const moment = z
  .union([
    written.transform((n) => (n < 1e11 ? n * 1000 : n)),
    z.iso.datetime({ offset: true }).transform((s) => Date.parse(s)),
  ])
  .refine((ms) => ms >= 0 && ms < 1e14);
const code = z.string().min(1).max(200);

const form = z
  .object({
    id: code,
    lat: written.pipe(latitude).optional(),
    lon: written.pipe(longitude).optional(),
    timestamp: moment,
  }) // prettier-ignore
  .refine((p) => (p.lat === undefined) === (p.lon === undefined))
  .transform((p) => ({ code: p.id, at: p.timestamp, lat: p.lat, lng: p.lon }));

const json = z
  .object({
    device_id: code,
    location: z.object({
      timestamp: moment,
      coords: z.object({ latitude, longitude }).optional(),
    }),
  })
  .transform(({ device_id, location }) => ({
    code: device_id,
    at: location.timestamp,
    lat: location.coords?.latitude,
    lng: location.coords?.longitude,
  }));

/**
 * The query string and body of one request; null when it is not a phone's message. A heartbeat without a fix, a time to
 * come or one older than 30 days is a message with no position: answered as taken, or the phone, which sends its queue
 * in order and repeats what is refused, would never get past it.
 */
export function parsePosition(query: URLSearchParams, body: string, type: string | null, now: Date): Sent | null {
  let read;
  if (type?.startsWith("application/json")) {
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return null;
    }
    read = json.safeParse(value);
  } else {
    const fields = Object.fromEntries([...query, ...new URLSearchParams(body)]);
    read = form.safeParse(fields);
  }
  if (!read.success) return null;
  const { code, at, lat, lng } = read.data;
  const age = now.getTime() - at;
  const kept = lat !== undefined && lng !== undefined && age >= -AHEAD_MS && age <= KEPT_DAYS * 86_400_000;
  return { code, position: kept ? { at: new Date(at), lat, lng } : null };
}

/** A phone is heard from while its last position is at most this old. */
const SIGNAL_MS = 5 * 60_000;

export type Phone = { heard: boolean; text: string };

/** What R6 and R10 say of a bus's phone; `heard` is said as "Connected" on R6 and "Sending" on the map, as drawn. */
export function phoneState(registered: boolean, lastAt: Date | null, now: Date, heard = "Connected"): Phone {
  if (!registered) return { heard: false, text: "No phone" };
  if (!lastAt) return { heard: false, text: "No signal yet" };
  const age = now.getTime() - lastAt.getTime();
  if (age <= SIGNAL_MS) return { heard: true, text: heard };
  const minutes = Math.floor(age / 60_000);
  const [n, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 1440
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / 1440), "day"];
  return { heard: false, text: `No signal for ${n} ${unit}${n === 1 ? "" : "s"}` };
}

type Times = Record<"morningFrom" | "morningTo" | "afternoonFrom" | "afternoonTo", string | null>;

/** The trip of the hour, from the bus's own trip times; `clock` is "14:02". Null outside both. */
export function tripAt(t: Times, clock: string): "Morning" | "Afternoon" | null {
  const within = (from: string | null, to: string | null) =>
    from !== null && to !== null && from.slice(0, 5) <= clock && clock <= to.slice(0, 5);
  if (within(t.morningFrom, t.morningTo)) return "Morning";
  return within(t.afternoonFrom, t.afternoonTo) ? "Afternoon" : null;
}
