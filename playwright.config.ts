import { defineConfig } from "@playwright/test";

// every spec may reach the local database or the admin API (DATABASE_URL, SUPABASE_*): load .env.local once, here,
// rather than rely on whichever spec happens to load it first (Codex, PR #25)
process.loadEnvFile(".env.local");

// the app's own mails go to the local mail catcher (the Supabase CLI's, ADR-029), whatever .env.local holds: a test
// run never reaches a real mailbox. Set here for the server started below and for email.spec, which reads them back
Object.assign(process.env, {
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "44325",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  MAIL_FROM: "office@raiz.test",
});

// Nomod is never called: Raiz Learning Centre pays online against pay.spec's stand-in on this machine, with a made-up
// key and secret. Raiz Global has none, so it shows no Pay button.
Object.assign(process.env, {
  NOMOD_KEY_RLC: "e2e-made-up-key",
  NOMOD_WEBHOOK_SECRET_RLC: `whsec_${Buffer.from("e2e made-up secret").toString("base64")}`,
  NOMOD_API_URL: "http://127.0.0.1:3199",
});

// e2e has its own port, so a local run never reuses (and tests) the owner's `pnpm dev` on 3000
const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  // specs share the seeded users and one database; sign-out is global per user, so parallel specs would race
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    // production build: no cold dev compiles, same as what ships
    command: `pnpm build && pnpm start --port ${port}`,
    url: `http://localhost:${port}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
