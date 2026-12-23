import { describe, expect, it } from "vitest";
import { scrubEvent } from "@/lib/sentry";

describe("Sentry events carry no form data (architecture §9)", () => {
  it("drops a failed query's params, which hold the child's and parents' details", () => {
    const event = {
      exception: {
        values: [
          {
            type: "DrizzleQueryError",
            value:
              'Failed query: insert into "guardian" ("full_name", "mobile") values ($1, $2)\nparams: Fictional Father,+971500000000',
          },
          { type: "PostgresError", value: 'new row for relation "guardian" violates check constraint "x"' },
        ],
      },
    };
    expect(scrubEvent(event).exception!.values!.map((v) => v.value)).toEqual([
      'Failed query: insert into "guardian" ("full_name", "mobile") values ($1, $2)\nparams: [removed]',
      'new row for relation "guardian" violates check constraint "x"',
    ]);
  });

  it("drops a bus phone's code, sent in the query string or the body (app/api/bus-position)", () => {
    const event = {
      request: { url: "https://erp.example/api/bus-position?id=secret", query_string: "id=secret", data: "id=secret" },
      contexts: { nextjs: { request_path: "/api/bus-position?id=secret" } },
    };
    expect(scrubEvent(event)).toEqual({
      request: { url: "https://erp.example/api/bus-position" },
      contexts: { nextjs: { request_path: "/api/bus-position" } },
    });
  });

  it("drops a family link's token and what its pages post (ADR-059)", () => {
    const event = {
      request: {
        url: "https://erp.example/family/choose-password?token=abc_-123",
        query_string: "token=abc_-123",
        data: "password=Secret-pass-123",
        headers: { referer: "https://erp.example/family/choose-password?token=abc_-123" },
      },
      contexts: { nextjs: { request_path: "/family/choose-password?token=abc_-123" } },
      breadcrumbs: [{ data: { url: "/family/choose-password?token=abc_-123", "http.query": "?token=abc_-123" } }],
    };
    expect(JSON.stringify(scrubEvent(event))).not.toMatch(/abc_-123|Secret-pass/);
    expect(event.request.url).toBe("https://erp.example/family/choose-password");
  });

  it("drops a payment link's token, which is part of its address (stage 4)", () => {
    const token = "Ab1_-".repeat(8) + "xyz";
    const at = `/pay/${token}/0f8fad5b`;
    const event = {
      request: { url: `https://erp.example${at}`, headers: { referer: `https://erp.example${at}` } },
      contexts: { nextjs: { request_path: at } },
      breadcrumbs: [{ data: { url: at } }],
    };
    expect(JSON.stringify(scrubEvent(event))).not.toContain(token);
    expect(event.request.url).toBe("https://erp.example/pay/[removed]/0f8fad5b");
  });

  it("sends no request's body or cookies, and nothing of Nomod's webhook but its address", () => {
    const event = {
      request: {
        url: "https://erp.example/api/nomod/rlc",
        data: '{"data":{"customer":{"email":"payer@example.com"}}}',
        headers: { "svix-signature": "v1,abc" },
        cookies: { a: "b" },
      },
      contexts: { nextjs: { request_path: "/api/nomod/rlc" } },
    };
    expect(scrubEvent(event).request).toEqual({ url: "https://erp.example/api/nomod/rlc" });
    const other = { request: { url: "https://erp.example/login", data: "password=Secret-pass-123" } };
    expect(scrubEvent(other).request).toEqual({ url: "https://erp.example/login" });
  });

  it("takes a link's token out of the event's transaction too", () => {
    const token = "Ab1_-".repeat(8) + "xyz";
    expect(scrubEvent({ transaction: `GET /pay/${token}` }).transaction).toBe("GET /pay/[removed]");
  });

  it("leaves other events as they are", () => {
    const plain = { message: "x" } as { message: string; exception?: undefined };
    expect(scrubEvent(plain)).toEqual({ message: "x" });
  });
});
