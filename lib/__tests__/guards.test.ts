import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(join(dir, f), "utf8") }));

describe("no unguarded action (ADR-003)", () => {
  // no session exists yet / sign-out needs none / the parent form is public by design (ADR-011: honeypot, rate limit, zod)
  const PUBLIC = new Set(["loginAction", "logoutAction", "submitPublicApplicationAction"]);
  for (const { f, src } of read("lib/actions")) {
    const names = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    for (const name of names.filter((n) => !PUBLIC.has(n))) {
      it(`${f}: ${name} calls authorize() or guarded()`, () => {
        const start = src.indexOf(`function ${name}`);
        const next = src.indexOf("\nexport ", start); // only this function's own body
        expect(src.slice(start, next === -1 ? undefined : next)).toMatch(/\b(authorize|guarded)\(/);
      });
    }
  }
});

describe("fee engine is pure (M1)", () => {
  it("lib/fees imports only its own files: no lib/db, no I/O", () => {
    for (const { f, src } of read("lib/fees")) {
      const imports = [...src.matchAll(/\bfrom\s+["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']/g)];
      expect(
        imports.map((m) => m[1] ?? m[2]).filter((p) => !p.startsWith("./")),
        `lib/fees/${f}`,
      ).toEqual([]);
    }
  });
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
