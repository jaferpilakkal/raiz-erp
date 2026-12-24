import { describe, expect, it } from "vitest";
import { documentTitle } from "../labels";

describe("documentTitle: the Activity log names each document by its kind", () => {
  it("the letter, the cards and the leaving certificate carry their version; money documents have none", () => {
    expect(documentTitle("admission_letter", 2)).toBe("Letter v2 generated");
    expect(documentTitle("id_card", 1)).toBe("ID card v1 generated");
    expect(documentTitle("ot_card", 3)).toBe("OT card v3 generated");
    expect(documentTitle("leaving_certificate", 2)).toBe("Leaving certificate v2 generated");
    expect(documentTitle("receipt", 1)).toBe("Receipt generated");
    expect(documentTitle("credit_note", 1)).toBe("Credit note generated");
    expect(documentTitle("refund_letter", 1)).toBe("Refund letter generated");
  });
});
