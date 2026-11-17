import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const alias = { "@": fileURLToPath(new URL(".", import.meta.url)) };

export default defineConfig({
  resolve: { alias },
  test: {
    include: ["lib/**/__tests__/**/*.test.ts", "scripts/__tests__/**/*.test.ts"],
    environment: "node",
    // M1 done-means: every line of the fee engine is exercised by its tests.
    coverage: { provider: "v8", include: ["lib/fees/**/*.ts"], reporter: ["text"], thresholds: { lines: 100 } },
  },
});
