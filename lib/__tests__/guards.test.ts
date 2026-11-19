import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(join(dir, f), "utf8") }));

describe("no unguarded action (ADR-003)", () => {
  // no session exists yet / sign-out needs none / the parent form is public by design (ADR-011: honeypot, rate limit, zod)
  // / a reset request has no session and answers the same for any email / a staff member sets only their own password,
  // with the session an invite or reset link opened (requireUser; M9b)
  const PUBLIC = new Set([
    "loginAction",
    "logoutAction",
    "submitPublicApplicationAction",
    "forgotPasswordAction",
    "setPasswordAction",
  ]);
  /** A top-level function's own body: from its declaration to the next top-level declaration. */
  const body = (src: string, name: string) => {
    const start = src.search(new RegExp(`\\bfunction ${name}[<(]`)); // generic helpers: function guarded<S>(
    const rest = src.slice(start + 1).search(/\n(export |async function |function |const |type )/);
    return src.slice(start, rest === -1 ? undefined : start + 1 + rest);
  };
  for (const { f, src } of read("lib/actions")) {
    // local helpers count only if their own body calls authorize(), so removing it there fails every caller
    const helpers = [...src.matchAll(/^async function (\w+)/gm)]
      .map((m) => m[1])
      .filter((h) => /\bauthorize\(/.test(body(src, h)));
    const guard = new RegExp(`\\b(${["authorize", ...helpers].join("|")})\\(`);
    const names = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    for (const name of names.filter((n) => !PUBLIC.has(n))) {
      it(`${f}: ${name} calls authorize(), directly or through a local helper that does`, () => {
        expect(body(src, name)).toMatch(guard);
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

describe("staff creation with no signed-in actor stays out of the web app (go-live B10)", () => {
  // createStaffWithLink checks no role: it is the owner's script's way in (scripts/ops/create-staff.ts). A server
  // action, a route or a component that called it would let anyone who reaches it make a super admin.
  it("nothing under app/, components/ or lib/actions mentions it", () => {
    for (const dir of ["app", "components", "lib/actions"]) {
      for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((n) => /\.tsx?$/.test(n))) {
        expect(readFileSync(join(dir, f), "utf8"), `${dir}/${f}`).not.toMatch(/\bcreateStaffWithLink\b/);
      }
    }
  });
});

describe("the app runs next to its database (ADR-020)", () => {
  it("vercel.json pins functions to bom1, Mumbai: Supabase's ap-south-1", () => {
    // Vercel's default is iad1 (Washington): every query then crossed the globe, 2–7 s per click
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).regions).toEqual(["bom1"]);
  });
  it("getUser is React's cache(): the staff layout and its page share one Auth check, and each request makes its own", () => {
    // React scopes cache() to one server request; a memo of our own (a module variable) would hand one staff member's
    // session to the next request. Its per-request behaviour is React's to test: it needs React's server renderer.
    const src = readFileSync("lib/auth/index.ts", "utf8");
    expect(src).toMatch(/^import \{ cache \} from "react";$/m);
    expect(src).toMatch(/^export const getUser = cache\(async \(\)/m);
  });
});
