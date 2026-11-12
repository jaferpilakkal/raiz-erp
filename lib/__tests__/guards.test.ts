import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(join(dir, f), "utf8") }));

describe("no unguarded action (ADR-003)", () => {
  const PUBLIC = new Set(["loginAction", "logoutAction"]); // no session exists yet / sign-out needs none
  for (const { f, src } of read("lib/actions")) {
    const names = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    for (const name of names.filter((n) => !PUBLIC.has(n))) {
      it(`${f}: ${name} calls authorize()`, () => {
        const body = src.slice(src.indexOf(`function ${name}`));
        expect(body).toMatch(/authorize\(/);
      });
    }
  }
});

describe("every write path sets an actor", () => {
  it("actions and workflows never write through the global db()", () => {
    for (const dir of ["lib/actions", "lib/workflows"]) {
      for (const { f, src } of read(dir)) {
        expect(src, `${dir}/${f}`).not.toMatch(/\bdb\(\)\s*\.\s*(insert|update|delete)\b/);
      }
    }
  });
});
