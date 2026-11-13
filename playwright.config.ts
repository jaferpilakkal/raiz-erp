import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  // specs share the seeded users and one database; sign-out is global per user, so parallel specs would race
  workers: 1,
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    // production build: no cold dev compiles, same as what ships
    command: "pnpm build && pnpm start",
    url: "http://localhost:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
