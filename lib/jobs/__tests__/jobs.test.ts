import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/workflows/collection/online", () => ({ askWaiting: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/hr/leaving", () => ({ endLeavers: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/hr/expiry", () => ({ mailEndingPapers: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/transport/positions", () => ({ deleteOldPositions: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/family/invitations", () => ({ sendQueued: vi.fn(async () => 0) }));
const settings = vi.hoisted(() => ({ CRON_SECRET: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ ...settings, APP_TIMEZONE: "Asia/Dubai" }) }));
const { runJobs } = await import("..");
const { GET } = await import("@/app/api/cron/route");
const { endLeavers } = await import("@/lib/workflows/hr/leaving");
const { mailEndingPapers } = await import("@/lib/workflows/hr/expiry");
const { deleteOldPositions } = await import("@/lib/workflows/transport/positions");
const { sendQueued } = await import("@/lib/workflows/family/invitations");

afterEach(() => vi.clearAllMocks());

it("one job that fails is named, and the others still run", async () => {
  const last = vi.fn(async () => {});
  const broken = async () => {
    throw new Error("no");
  };
  expect(await runJobs("2027-10-25", { broken, last })).toEqual(["broken"]);
  expect(last).toHaveBeenCalledWith("2027-10-25");
});

describe("GET /api/cron", () => {
  const call = (authorization?: string) =>
    GET(new NextRequest("http://localhost/api/cron", { headers: authorization ? { authorization } : {} }));
  it("answers 401 and runs nothing without the secret, with another, or while none is set", async () => {
    settings.CRON_SECRET = undefined;
    expect((await call("Bearer undefined")).status).toBe(401);
    expect((await call("Bearer ")).status).toBe(401);
    settings.CRON_SECRET = "a-fictional-secret";
    expect((await call()).status).toBe(401);
    expect((await call("Bearer a-fictional-secre")).status).toBe(401);
    expect(endLeavers).not.toHaveBeenCalled();
  });
  it("runs every job with it, and answers 500 when one failed", async () => {
    settings.CRON_SECRET = "a-fictional-secret";
    expect((await call("Bearer a-fictional-secret")).status).toBe(200);
    expect(endLeavers).toHaveBeenCalledOnce();
    // what deletes, and what stays at 29 days, is tried against the database (tests/int/transport-positions.test.ts)
    expect(deleteOldPositions).toHaveBeenCalledExactlyOnceWith();
    vi.mocked(endLeavers).mockRejectedValueOnce(new Error("no"));
    const r = await call("Bearer a-fictional-secret");
    expect([r.status, await r.json()]).toEqual([500, { failed: ["leavers"] }]);
    expect(mailEndingPapers).toHaveBeenCalledTimes(2);
  });
  it("runs the invitations alone when asked, with the same secret, and nothing for another name", async () => {
    settings.CRON_SECRET = "a-fictional-secret";
    const ask = (job: string, authorization = "Bearer a-fictional-secret") =>
      GET(new NextRequest(`http://localhost/api/cron?job=${job}`, { headers: { authorization } }));
    expect((await ask("invitations", "Bearer wrong")).status).toBe(401);
    expect((await ask("invitations")).status).toBe(200);
    expect(sendQueued).toHaveBeenCalledOnce();
    expect((await ask("leavers")).status).toBe(400);
    expect(endLeavers).not.toHaveBeenCalled();
    expect((await call("Bearer a-fictional-secret")).status).toBe(200);
    expect(sendQueued).toHaveBeenCalledTimes(2); // the daily run sends a batch too
  });
});
