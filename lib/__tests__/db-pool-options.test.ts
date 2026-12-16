import { describe, expect, it } from "vitest";
import { POOL_OPTIONS } from "@/lib/db/client";

describe("database pool options", () => {
  it("keeps the pooler-safe setting and expires idle and old sockets", () => {
    expect(POOL_OPTIONS.prepare).toBe(false);
    expect(POOL_OPTIONS.idle_timeout).toBeGreaterThan(0);
    expect(POOL_OPTIONS.max_lifetime).toBeGreaterThan(0);
    expect(POOL_OPTIONS.connect_timeout).toBeGreaterThan(0);
    expect(POOL_OPTIONS.max).toBeLessThanOrEqual(10);
  });
});
