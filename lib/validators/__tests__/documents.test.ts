import { describe, expect, it } from "vitest";
import { documentParts, documentsSave } from "../documents";

const A = "0f2c6a1e-4b7d-4c3e-9a10-2b3c4d5e6f70.jpg";
const B = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d.pdf";

describe("the documents' staged files (ADR-038)", () => {
  it("each document's box holds up to two tokens, space-separated; a document left empty has none", () => {
    expect(documentParts.parse({ emiratesId: `${A} ${B}`, passport: "" })).toEqual({
      emiratesId: [A, B],
      sponsorEmiratesId: [],
      passport: [],
      other: [],
    });
    expect(documentParts.parse(undefined).other).toEqual([]);
  });

  it("refuses a third file and anything that is not a token (a path, another bucket's name)", () => {
    expect(documentParts.safeParse({ passport: `${A} ${B} ${A}` }).success).toBe(false);
    for (const crafted of ["../photos/applications/x/photo.jpg", "parts/" + A, A.replace(".jpg", ".png"), "a b"])
      expect(documentParts.safeParse({ other: crafted }).success).toBe(false);
  });

  it("a staff save needs at least one document's files", () => {
    expect(documentsSave.safeParse({}).success).toBe(false);
    expect(documentsSave.safeParse({ other: B }).success).toBe(true);
  });
});
