import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/workflows/collection/online", () => ({ askWaiting: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/hr/leaving", () => ({ endLeavers: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/hr/expiry", () => ({ mailEndingPapers: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/transport/positions", () => ({ deleteOldPositions: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/family/invitations", () => ({ sendQueued: vi.fn(async () => 0) }));
vi.mock("@/lib/workflows/family/reminders", () => ({ sendMonthReminders: vi.fn(async () => 0) }));
vi.mock("@/lib/workflows/reregistration", () => ({
  openDue: vi.fn(async () => {}),
  sendOpenings: vi.fn(async () => 0),
  sendLetters: vi.fn(async () => 0),
  sendReminders: vi.fn(async () => 0),
}));
vi.mock("@/lib/workflows/year-end", () => ({ closeYears: vi.fn(async () => {}), moveHomes: vi.fn(async () => {}) }));
vi.mock("@/lib/workflows/certificates", () => ({ sendCertificates: vi.fn(async () => {}) }));
const settings = vi.hoisted(() => ({ CRON_SECRET: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ ...settings, APP_TIMEZONE: "Asia/Dubai" }) }));
const { runJobs } = await import("..");
const { today } = await import("@/lib/db/applications");
const { GET } = await import("@/app/api/cron/route");
const invitations = await import("@/app/api/cron/invitations/route");
const reminders = await import("@/app/api/cron/reminders/route");
const { endLeavers } = await import("@/lib/workflows/hr/leaving");
const { mailEndingPapers } = await import("@/lib/workflows/hr/expiry");
const { deleteOldPositions } = await import("@/lib/workflows/transport/positions");
const { sendQueued } = await import("@/lib/workflows/family/invitations");
const { sendMonthReminders } = await import("@/lib/workflows/family/reminders");
const { openDue, sendLetters, sendOpenings, sendReminders } = await import("@/lib/workflows/reregistration");

const { closeYears, moveHomes } = await import("@/lib/workflows/year-end");
const { sendCertificates } = await import("@/lib/workflows/certificates");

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
    // the old year is completed and the new year's homes are in before anything reads the new year; re-registration
    // opens before the mails it queues go, and the certificates the night made go with them
    const order = [closeYears, moveHomes, openDue, sendOpenings, sendCertificates].map(
      (job) => vi.mocked<(...args: never[]) => unknown>(job).mock.invocationCallOrder[0]!,
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // what deletes, and what stays at 29 days, is tried against the database (tests/int/transport-positions.test.ts)
    expect(deleteOldPositions).toHaveBeenCalledExactlyOnceWith();
    vi.mocked(endLeavers).mockRejectedValueOnce(new Error("no"));
    const r = await call("Bearer a-fictional-secret");
    expect([r.status, await r.json()]).toEqual([500, { failed: ["leavers"] }]);
    expect(mailEndingPapers).toHaveBeenCalledTimes(2);
    expect(sendMonthReminders).not.toHaveBeenCalled(); // they have runs of their own
  });
});

describe("GET /api/cron/invitations", () => {
  const call = (authorization = "Bearer a-fictional-secret", search = "") =>
    invitations.GET(new NextRequest(`http://localhost/api/cron/invitations${search}`, { headers: { authorization } }));

  it("runs the queue of mail alone, with the same secret and nothing else", async () => {
    settings.CRON_SECRET = undefined;
    expect((await call("Bearer undefined")).status).toBe(401);
    settings.CRON_SECRET = "a-fictional-secret";
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call(undefined, "?job=leavers")).status).toBe(400);
    expect(sendQueued).not.toHaveBeenCalled();
    expect((await call()).status).toBe(200);
    expect(sendQueued).toHaveBeenCalledOnce();
    // one run of 40 for all of them, the same object
    for (const send of [sendOpenings, sendLetters, sendCertificates, sendReminders])
      expect(vi.mocked(send).mock.calls[0]![0]).toBe(vi.mocked(sendQueued).mock.calls[0]![0]);
    expect(openDue).not.toHaveBeenCalled();
    expect(endLeavers).not.toHaveBeenCalled();
    // the opening's mails go even when the invitations failed, and the job is named
    vi.mocked(sendOpenings).mockClear();
    vi.mocked(sendQueued).mockRejectedValueOnce(new Error("no"));
    const failed = await call();
    expect([failed.status, await failed.json()]).toEqual([500, { failed: ["invitations"] }]);
    expect(sendOpenings).toHaveBeenCalledOnce();
  });

  it("the clock sends a batch in every hour of the day: this run, or the daily one, which ends with a batch", async () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    const hours = crons
      .filter((c) => ["/api/cron", "/api/cron/invitations"].includes(c.path))
      .map((c) => /^0 (\d+) \* \* \*$/.exec(c.schedule)?.[1]); // one hour each: the plan allows an entry one run a day
    expect(hours.map(Number).sort((a, b) => a - b)).toEqual([...Array(24).keys()]);
    settings.CRON_SECRET = "a-fictional-secret";
    const daily = new NextRequest("http://localhost/api/cron", {
      headers: { authorization: "Bearer a-fictional-secret" },
    });
    expect((await GET(daily)).status).toBe(200);
    expect(sendQueued).toHaveBeenCalledOnce();
  });
});

describe("GET /api/cron/reminders", () => {
  const call = (authorization?: string, search = "") =>
    reminders.GET(
      new NextRequest(`http://localhost/api/cron/reminders${search}`, {
        headers: authorization ? { authorization } : {},
      }),
    );

  it("runs the reminders alone, told the day in Dubai, with the secret and nothing else", async () => {
    settings.CRON_SECRET = undefined;
    expect((await call("Bearer undefined")).status).toBe(401);
    settings.CRON_SECRET = "a-fictional-secret";
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("Bearer a-fictional-secret", "?job=leavers")).status).toBe(400);
    expect(sendMonthReminders).not.toHaveBeenCalled();
    expect((await call("Bearer a-fictional-secret")).status).toBe(200);
    expect(sendMonthReminders).toHaveBeenCalledExactlyOnceWith(today());
    expect(endLeavers).not.toHaveBeenCalled();
    expect(sendQueued).not.toHaveBeenCalled();
    vi.mocked(sendMonthReminders).mockRejectedValueOnce(new Error("no"));
    const r = await call("Bearer a-fictional-secret");
    expect([r.status, await r.json()]).toEqual([500, { failed: ["month reminders"] }]);
    expect(reminders.maxDuration).toBe(300);
  });

  it("every path the clock calls is a route that exists", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string }[] };
    expect(crons.map((c) => c.path)).toContain("/api/cron/reminders");
    for (const { path } of crons) expect(existsSync(`app${path}/route.ts`), path).toBe(true);
  });
});
