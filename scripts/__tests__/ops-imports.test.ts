import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// The ops scripts run under tsx as CommonJS, not through Vitest's bundler: a module there that pulls in react-pdf
// fails to load (@react-pdf/hyphenate exports only "import"), which broke the nightly retention step on 10 Dec 2026.
it("every module the ops scripts import loads under tsx", () => {
  const dir = join(process.cwd(), "scripts/ops");
  const modules = new Set(
    readdirSync(dir)
      .filter((f) => f.endsWith(".ts"))
      .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/from "(@\/lib\/[^"]+)"/g)].map((m) => m[1]!)),
  );
  expect(modules.size).toBeGreaterThan(0);
  const code = `Promise.all(${JSON.stringify([...modules])}.map((m) => import(m))).then(() => console.log("loaded"))`;
  const out = execFileSync(process.execPath, [join(process.cwd(), "node_modules/tsx/dist/cli.mjs"), "-e", code], {
    encoding: "utf8",
  });
  expect(out).toContain("loaded");
}, 300_000); // it starts its own process and loads everything there: 71 to 198 s on a busy PC
