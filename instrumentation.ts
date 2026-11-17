import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/lib/sentry";

// DSN is optional: without it Sentry stays off. PII is never sent (ARCHITECTURE §9).
export function register() {
  if (!process.env.SENTRY_DSN) return;
  Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0, beforeSend: scrubEvent });
}

export const onRequestError = Sentry.captureRequestError;
