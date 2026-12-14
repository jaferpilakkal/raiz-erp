import { z } from "zod";

// an unset variable and one left empty in the host's settings read alike
const blank = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t.optional());

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  SENTRY_DSN: z.string().optional(),
  APP_TIMEZONE: z.string().default("Asia/Dubai"),
  // The school's mailbox (ADR-029). All optional: without a host and a sender, email is off.
  SMTP_HOST: blank(z.string()),
  SMTP_PORT: blank(z.coerce.number().int().positive()),
  SMTP_USER: blank(z.string()),
  SMTP_PASSWORD: blank(z.string()),
  MAIL_FROM: blank(z.email()),
  // The daily run (ADR-047): Vercel sends it with the call. Without it nothing runs by the clock.
  CRON_SECRET: blank(z.string()),
});

export type Env = z.infer<typeof schema>;

/** Every variable the app reads. The env-names guard test and the go-live runbook check against this list. */
export const ENV_KEYS = Object.keys(schema.shape);

/** Validates a raw env object; throws one readable error listing every bad variable. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const names = r.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment: ${names}`);
  }
  return r.data;
}

let cached: Env | undefined;
/** Server-only. Call at use time, not at import, so builds without secrets still work. */
export function env(): Env {
  return (cached ??= parseEnv(process.env));
}
