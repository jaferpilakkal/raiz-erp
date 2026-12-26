import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const worker = readFileSync("public/sw.js", "utf8");
const page = readFileSync("public/offline.html", "utf8");

type Handler = (event: unknown) => void;

/** The service worker run against stand-ins for the browser's `self`, `caches` and `fetch`. */
function load(fetch: () => Promise<unknown>, onLine = false) {
  const handlers: Record<string, Handler> = {};
  const stored: string[] = [];
  const caches = {
    open: async () => ({ add: async (r: { url: string }) => void stored.push(r.url) }),
    match: async (url: string) => (stored.includes(url) ? `kept:${url}` : undefined),
    keys: async () => [],
    delete: async () => true,
  };
  const self = {
    addEventListener: (type: string, h: Handler) => void (handlers[type] = h),
    navigator: { onLine },
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined },
  };
  class Request {
    constructor(public url: string) {}
  }
  runInNewContext(worker, { self, caches, fetch, Request, Response: { error: () => "network error" } });

  const install = async () => {
    let done: Promise<unknown> = Promise.resolve();
    handlers.install!({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  /** What the worker answers a request with; undefined when it leaves it to the browser. */
  const answer = (mode: string, method = "GET") => {
    let reply: Promise<unknown> | undefined;
    handlers.fetch!({ request: { mode, method }, respondWith: (p: Promise<unknown>) => (reply = p) });
    return reply;
  };
  return { install, answer, stored };
}

describe("the no-internet page's service worker", () => {
  it("keeps only the no-internet page on the device: no page of the app, so nothing private", async () => {
    const sw = load(vi.fn());
    await sw.install();
    expect(sw.stored).toEqual(["/offline.html"]);
  });

  it("answers a page that cannot be fetched with the no-internet page", async () => {
    const sw = load(() => Promise.reject(new TypeError("offline")));
    await sw.install();
    await expect(sw.answer("navigate")).resolves.toBe("kept:/offline.html");
  });

  // a page passed through a service worker loses a redirect that says its address twice ("/a, /a")
  it("leaves a page to the browser while there is a network, so no redirect goes through it", () => {
    const sw = load(vi.fn(), true);
    expect(sw.answer("navigate")).toBeUndefined();
  });

  it("passes a page through if it can be fetched after all", async () => {
    const sw = load(async () => "from the server");
    await expect(sw.answer("navigate")).resolves.toBe("from the server");
  });

  it("leaves everything else to the browser: data, images and forms being sent", () => {
    const sw = load(vi.fn());
    expect(sw.answer("cors")).toBeUndefined();
    expect(sw.answer("no-cors")).toBeUndefined();
    expect(sw.answer("navigate", "POST")).toBeUndefined();
  });

  it("fails as the browser would if the kept page is gone", async () => {
    const sw = load(() => Promise.reject(new TypeError("offline")));
    await expect(sw.answer("navigate")).resolves.toBe("network error");
  });

  it("the no-internet page needs nothing from the network", () => {
    expect(page).not.toMatch(/(src|href)\s*=\s*["'](?!data:)/);
    expect(page).not.toMatch(/url\((?!["']?data:)/);
  });
});
