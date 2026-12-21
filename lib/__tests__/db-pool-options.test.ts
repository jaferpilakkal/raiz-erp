import { describe, expect, it, vi } from "vitest";

const attached = vi.hoisted(() => [] as unknown[]);
vi.mock("@vercel/functions", () => ({ attachDatabasePool: (pool: unknown) => attached.push(pool) }));
vi.mock("@/lib/env", () => ({ env: () => ({ DATABASE_URL: "postgres://u:p@localhost:5432/db" }) }));

import { db, POOL_OPTIONS } from "@/lib/db/client";

describe("database pool options", () => {
  it("keeps the pooler-safe setting and expires idle and old sockets", () => {
    expect(POOL_OPTIONS.prepare).toBe(false);
    expect(POOL_OPTIONS.idle_timeout).toBeGreaterThan(0);
    expect(POOL_OPTIONS.max_lifetime).toBeGreaterThan(0);
    expect(POOL_OPTIONS.connect_timeout).toBeGreaterThan(0);
    expect(POOL_OPTIONS.max).toBeLessThanOrEqual(3);
  });

  it("sends one query at a time on a socket and gives up on a silent pooler", () => {
    expect(POOL_OPTIONS.max_pipeline).toBe(1);
    expect(POOL_OPTIONS.query_timeout).toBeGreaterThan(0);
    expect(POOL_OPTIONS.query_timeout).toBeLessThan(60);
  });

  it("hands the pool to Vercel once, so a frozen instance cannot keep its sockets", () => {
    db();
    db();
    expect(attached).toHaveLength(1);
    const pool = attached[0] as { options: { idle_timeout: number } };
    expect(pool.options.idle_timeout).toBe(POOL_OPTIONS.idle_timeout);
  });
});
