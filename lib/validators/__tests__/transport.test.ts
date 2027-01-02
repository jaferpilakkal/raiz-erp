import { describe, expect, it } from "vitest";
import { transportListParams } from "@/lib/validators/transport";

const institution = "11111111-1111-4111-8111-111111111111";

describe("the address of Students, as its file and its print take it", () => {
  it("takes the filters and the format", () => {
    const r = transportListParams.safeParse({ institution, bus: institution, tab: "unassigned", format: "csv" });
    expect(r.success && r.data.filter.busId).toBe(institution);
  });
  it("refuses a key it does not know, so a misspelled filter never lists more than was asked", () => {
    expect(transportListParams.safeParse({ institution, busId: institution }).success).toBe(false);
  });
});
