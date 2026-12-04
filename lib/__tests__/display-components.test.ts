import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_TIMEZONE: "Asia/Dubai" }) }));
import { DateText } from "@/components/ui/date-text";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { NumberFormat } from "@/components/ui/number-format";

const text = (html: string) => html.replace(/<[^>]*>/g, "");

describe("Empty", () => {
  it("shows a muted dash and reads out as None", () => {
    const html = renderToStaticMarkup(createElement(Empty));
    expect(html).toContain("text-muted-foreground");
    expect(html).toContain('<span aria-hidden="true">\u2013</span>');
    expect(html).toContain('<span class="sr-only">None</span>');
  });
});

describe("Money", () => {
  it("whole dirhams, tabular, never wrapping", () => {
    const html = renderToStaticMarkup(createElement(Money, { value: 2700 }));
    expect(text(html)).toBe("AED 2,700");
    expect(html).toContain("whitespace-nowrap");
    expect(html).toContain("tabular-nums");
  });
  it("bare drops the currency; fils uses formatFils; a negative has a real minus", () => {
    expect(text(renderToStaticMarkup(createElement(Money, { value: 2700, bare: true })))).toBe("2,700");
    expect(text(renderToStaticMarkup(createElement(Money, { value: 154476, fils: true })))).toBe("AED 1,544.76");
    expect(text(renderToStaticMarkup(createElement(Money, { value: -500 })))).toBe("\u2212AED 500");
  });
  it("none gives the empty mark", () => {
    for (const value of [null, undefined]) {
      const html = renderToStaticMarkup(createElement(Money, { value }));
      expect(html).toContain("None");
      expect(html).not.toContain("AED");
    }
  });
});

describe("DateText", () => {
  it("an ISO date is a <time> with formatDate text", () => {
    const html = renderToStaticMarkup(createElement(DateText, { value: "2026-12-01" }));
    expect(html).toMatch(/^<time dateTime="2026-12-01"[^>]*>1 Dec 2026<\/time>$/);
  });
  it("a moment is a <time> with formatDateTime text", () => {
    const d = new Date("2026-11-14T09:05:00Z");
    const html = renderToStaticMarkup(createElement(DateText, { value: d }));
    expect(html).toContain(`<time dateTime="${d.toISOString()}"`);
    expect(text(html)).toMatch(/^14 Nov 2026, \d\d:\d\d$/);
  });
  it("none or blank gives the empty mark", () => {
    for (const value of [null, undefined, ""]) {
      const html = renderToStaticMarkup(createElement(DateText, { value }));
      expect(html).toContain("None");
      expect(html).not.toContain("<time");
    }
  });
});

describe("NumberFormat", () => {
  it("line 1 the next number, line 2 the template and where it starts", () => {
    const html = renderToStaticMarkup(
      createElement(NumberFormat, { next: "RLC-T1-2027-0006", template: "RLC-T1-{YYYY}-{NNNN}", first: 1 }),
    );
    expect(html).toContain("RLC-T1-2027-0006");
    expect(html).toContain("font-mono");
    expect(html).toContain("text-muted-foreground");
    expect(text(html)).toBe("RLC-T1-2027-0006Format RLC-T1-{YYYY}-{NNNN}, starts at 1");
  });
  it("no numbers left, no first number", () => {
    const html = renderToStaticMarkup(createElement(NumberFormat, { next: null, template: "X-{N}" }));
    expect(text(html)).toBe("No numbers left in this format: set a longer one.Format X-{N}");
  });
});
