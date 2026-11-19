import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const alias = { "@": fileURLToPath(new URL(".", import.meta.url)) };

export default defineConfig({
  resolve: { alias },
  test: {
    include: ["lib/**/__tests__/**/*.test.ts", "scripts/__tests__/**/*.test.ts"],
    environment: "node",
    // the image-hardening tests re-encode real photos; 30 s was too close on a slow PC. Fewer workers = less contention.
    testTimeout: 60_000,
    hookTimeout: 60_000, // setup steps too (new-branch.test.ts builds a git origin in beforeAll)
    maxWorkers: 4,
    // M1 done-means: every line of the fee engine is exercised by its tests.
    coverage: { provider: "v8", include: ["lib/fees/**/*.ts"], reporter: ["text"], thresholds: { lines: 100 } },
  },
});
