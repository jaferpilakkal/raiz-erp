import { describe, expect, it } from "vitest";
import { institutionTone } from "../institutions";

describe("institutionTone", () => {
  it("Raiz Global is green and Raiz Learning Centre purple, whatever list they come from", () => {
    expect(institutionTone("Raiz Global")).toBe("green");
    expect(institutionTone("Raiz Global Learning")).toBe("green");
    expect(institutionTone("Raiz Learning Centre")).toBe("purple");
  });
});
