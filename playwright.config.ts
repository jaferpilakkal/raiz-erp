import { defineConfig } from "@playwright/test";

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
