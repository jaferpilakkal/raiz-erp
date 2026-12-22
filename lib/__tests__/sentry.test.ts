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

  it("leaves other events as they are", () => {
    const plain = { message: "x" } as { message: string; exception?: undefined };
    expect(scrubEvent(plain)).toEqual({ message: "x" });
  });
});
