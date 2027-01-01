import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_TIMEZONE: "Asia/Dubai" }) }));
import { Statement } from "@/components/books/Statement";

const html = (rows: Parameters<typeof Statement>[0]["rows"], columns?: string[]) =>
  renderToStaticMarkup(createElement(Statement, { label: "Report", head: "VAT", columns, rows }));

describe("Statement", () => {
  it("does not draw a column with words in it as money, so a phone puts no AED before them", () => {
    const out = html(
      [
        { label: "VAT on income", fils: [100] },
        { label: "Settled", fils: [], text: ["month open"] },
      ],
      ["Jan 2027"],
    );
    expect(out).not.toContain("data-money");
    expect(out).not.toContain("data-pairs");
    expect(out).toContain("Jan 2027");
    expect(out).toContain("Amounts in AED");
  });

  it("a column of amounts alone is money, and what the whole comes to stands between two lines", () => {
    const out = html([{ label: "Net profit", fils: [100], total: "report" }]);
    expect(out).toContain("data-money");
    expect(out).toContain("Amount (AED)");
    expect(out).toContain("border-y-2");
  });
});
