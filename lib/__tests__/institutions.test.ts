import { describe, expect, it } from "vitest";
import { institutionTone } from "../institutions";

describe("institutionTone", () => {
  it("is the colour Masters keeps, whatever the institution is called; one it does not know is purple", () => {
    const tones = { "Raiz Global": "purple", "Example School": "green" } as const;
    expect(institutionTone(tones, "Raiz Global")).toBe("purple");
    expect(institutionTone(tones, "Example School")).toBe("green");
    expect(institutionTone(tones, "Another School")).toBe("purple");
    expect(institutionTone(tones, "constructor")).toBe("purple");
  });
});
