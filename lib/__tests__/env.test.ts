import { describe, expect, it } from "vitest";
import { parseEnv } from "../env";

const ok = {
  DATABASE_URL: "postgres://x",
  SUPABASE_URL: "http://127.0.0.1:44321",
  SUPABASE_PUBLISHABLE_KEY: "a",
  SUPABASE_SECRET_KEY: "s",
};

describe("parseEnv", () => {
  it("accepts a complete env and defaults the timezone", () => {
    expect(parseEnv(ok).APP_TIMEZONE).toBe("Asia/Dubai");
  });
  it("lists every missing variable without echoing values", () => {
    expect(() => parseEnv({ SUPABASE_URL: "nope" })).toThrow(/DATABASE_URL.*SUPABASE_URL.*SUPABASE_PUBLISHABLE_KEY/);
  });
});
