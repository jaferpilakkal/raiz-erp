import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEYS = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
const COMPLETE = {
  DATABASE_URL: "postgres://x",
  SUPABASE_URL: "http://127.0.0.1:44321",
  SUPABASE_PUBLISHABLE_KEY: "p",
  SUPABASE_SECRET_KEY: "s",
};

const load = () => import("../../next.config");

describe("next.config.ts environment check", () => {
  beforeEach(() => {
    vi.resetModules();
    for (const k of KEYS) vi.stubEnv(k, undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("a production build on Vercel without the variables fails, naming them", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    await expect(load()).rejects.toThrow(/Invalid environment: DATABASE_URL, SUPABASE_URL/);
  });

  it("a production build with every variable loads", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    for (const [k, v] of Object.entries(COMPLETE)) vi.stubEnv(k, v);
    await expect(load()).resolves.toHaveProperty("default");
  });

  it("local, CI and preview builds load without secrets", async () => {
    vi.stubEnv("VERCEL_ENV", undefined);
    await expect(load()).resolves.toHaveProperty("default");
    vi.resetModules();
    vi.stubEnv("VERCEL_ENV", "preview");
    await expect(load()).resolves.toHaveProperty("default");
  });
});
