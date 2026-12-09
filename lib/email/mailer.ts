// The school's mailbox (ADR-029): nodemailer over SMTP, settings in the hosting environment only. With no SMTP host
// or sender set, email is off: nothing is attempted and the screens say "Email is not set up".
import nodemailer from "nodemailer";
import { env, type Env } from "@/lib/env";

export type Mail = {
  to: string;
  /** The institution's name: the sender the parent sees, on the school's one mailbox. */
  fromName: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
};
export type Transport = { sendMail(mail: object): Promise<unknown>; close?(): void };

type Settings = { host: string; port: number; user?: string; password?: string; from: string };

/** The SMTP settings, or null when email is off. Port 465 is TLS from the start; any other port upgrades (STARTTLS). */
export function mailSettings(e: Pick<Env, "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASSWORD" | "MAIL_FROM">) {
  if (!e.SMTP_HOST || !e.MAIL_FROM) return null;
  const settings: Settings = {
    host: e.SMTP_HOST,
    port: e.SMTP_PORT ?? 465,
    user: e.SMTP_USER,
    password: e.SMTP_PASSWORD,
    from: e.MAIL_FROM,
  };
  return settings;
}

let stub: { transport: Transport; from: string } | null = null;
/** Tests only: every mail goes to this transport instead of a server (never a real one, plan M15 decision 8). */
export function useTransport(transport: Transport | null, from = "office@raiz.test") {
  stub = transport && { transport, from };
}

export const emailOn = () => stub !== null || mailSettings(env()) !== null;

/** What nodemailer is handed for one mail: the school's mailbox under the institution's name, replies to the same. */
export const envelope = (mail: Mail, from: string) => ({
  from: { name: mail.fromName, address: from },
  replyTo: from,
  to: mail.to,
  subject: mail.subject,
  text: mail.text,
  attachments: mail.attachments,
});

/**
 * Opens the mailbox for one batch and closes it after: `send` resolves to null when the server took the mail, or to
 * the server's error (never throws), so one bad address does not stop the next. Null when email is off.
 */
export async function withMailbox<T>(run: (send: (mail: Mail) => Promise<string | null>) => Promise<T>) {
  const s = stub ? null : mailSettings(env());
  if (!stub && !s) return null;
  const transport: Transport =
    stub?.transport ??
    nodemailer.createTransport({
      host: s!.host,
      port: s!.port,
      secure: s!.port === 465,
      auth: s!.user ? { user: s!.user, pass: s!.password } : undefined,
      pool: true, // one connection for the batch (a reminder run sends many)
      maxConnections: 1,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  const from = stub?.from ?? s!.from;
  try {
    return await run((mail) =>
      transport.sendMail(envelope(mail, from)).then(
        () => null,
        // the server's own words, cut short: a row's `error` is read by the office, not a log
        (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300) || "failed",
      ),
    );
  } finally {
    if (!stub) transport.close?.();
  }
}
