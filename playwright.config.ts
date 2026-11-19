import { defineConfig } from "@playwright/test";

// every spec may reach the local database or the admin API (DATABASE_URL, SUPABASE_*): load .env.local once, here,
// rather than rely on whichever spec happens to load it first (Codex, PR #25)
process.loadEnvFile(".env.local");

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
