import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartBar } from "@/components/ui/chart-bar";
import { ChartColumns } from "@/components/ui/chart-columns";
import { ChartShare } from "@/components/ui/chart-share";
import { compact, percents, sharePercent } from "@/lib/charts";

const text = (html: string) => html.replace(/<[^>]*>/g, "");

describe("chart arithmetic", () => {
  it("percents add up to exactly 100, whatever the split", () => {
    for (const v of [[1, 1, 1], [1, 2], [7, 3, 90], [33, 33, 34], [5], [1, 1, 1, 1, 1, 1, 1], [0, 0, 9]])
      expect(percents(v).reduce((a, b) => a + b, 0)).toBe(100);
    expect(percents([1, 1, 1])).toEqual([34, 33, 33]);
  });
  it("no data is all zeros, never a division by zero", () => {
    expect(percents([0, 0, 0])).toEqual([0, 0, 0]);
    expect(sharePercent(5, 0)).toBe(0);
  });
  it("compact labels", () => {
    expect([950, 1000, 12_340, 999_999, 1_250_000, -4200].map(compact)).toEqual([
      "950",
      "1k",
      "12.3k",
      "1M",
      "1.3M",
      "−4.2k",
    ]);
  });
});

describe("ChartShare", () => {
  const parts = [
    { label: "Collected", value: 600, text: "AED 600", tone: "success" as const },
    { label: "Pending", value: 300, text: "AED 300", tone: "warning" as const },
    { label: "Not yet due", value: 100, text: "AED 100", tone: "neutral" as const },
  ];
  it("draws one part per value, as wide as its share, and says each number and percent as text", () => {
    const html = renderToStaticMarkup(createElement(ChartShare, { label: "Fees", parts, empty: "None." }));
    expect([...html.matchAll(/data-part="true"[^>]*flex-grow:(\d+)/g)].map((m) => Number(m[1]))).toEqual([
      600, 300, 100,
    ]);
    expect(text(html)).toContain("Collected");
    expect(text(html)).toContain("AED 600 · 60%");
    expect(text(html)).toContain("AED 100 · 10%");
  });
  it("a part of nothing has no width but still says so; no data at all shows the empty state", () => {
    const some = parts.map((p, i) => ({ ...p, value: i === 1 ? 0 : p.value, text: i === 1 ? "AED 0" : p.text }));
    const html = renderToStaticMarkup(createElement(ChartShare, { label: "Fees", parts: some, empty: "None." }));
    expect(html.match(/data-part/g)).toHaveLength(2);
    expect(text(html)).toContain("PendingAED 0 · 0%");
    const none = parts.map((p) => ({ ...p, value: 0 }));
    const empty = renderToStaticMarkup(
      createElement(ChartShare, { label: "Fees", parts: none, empty: "No fees yet." }),
    );
    expect(text(empty)).toBe("No fees yet.");
    expect(empty).not.toContain("data-part");
  });
});

describe("ChartBar", () => {
  it("each row carries its number and share as text, a link when given", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, {
        label: "Admissions",
        items: [
          { label: "Submitted", value: 10 },
          { label: "Enrolled", value: 4, href: "/students" },
        ],
        empty: "None.",
      }),
    );
    expect(text(html)).toContain("Submitted10 · 71%");
    expect(text(html)).toContain("Enrolled4 · 29%");
    expect(html).toContain('href="/students"');
  });
  it("bars that split one whole add up to 100", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, {
        label: "Grades",
        items: [1, 1, 1].map((value, i) => ({ label: `G${i}`, value })),
        empty: "None.",
      }),
    );
    const shares = [...text(html).matchAll(/ \u00b7 (\d+)%/g)].map((m) => Number(m[1]));
    expect(shares).toEqual([34, 33, 33]);
    for (const m of html.matchAll(/width:([\d.]+)%/g)) expect(Number(m[1])).toBeCloseTo(100 / 3, 5);
  });
  it("a share against a given total (a funnel against its first row)", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, {
        label: "Admissions",
        total: 10,
        items: [
          { label: "Submitted", value: 10 },
          { label: "Enrolled", value: 4 },
        ],
        empty: "None.",
      }),
    );
    expect(text(html)).toContain("Submitted10 · 100%");
    expect(text(html)).toContain("Enrolled4 · 40%");
    // one scale: the bar is as long as the percent beside it
    expect([...html.matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]))).toEqual([100, 40]);
  });
  it("zero data shows the empty state", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, { label: "Grades", items: [{ label: "Grade 1", value: 0 }], empty: "No students yet." }),
    );
    expect(text(html)).toBe("No students yet.");
  });
});

describe("ChartColumns", () => {
  it("columns with their full figures in a table, and the empty state for no money", () => {
    const columns = [
      { label: "Apr", value: 1200, text: "AED 1,200" },
      { label: "May", value: 0, text: "AED 0" },
    ];
    const html = renderToStaticMarkup(createElement(ChartColumns, { label: "By month", columns, empty: "None." }));
    expect(html.match(/data-column/g)).toHaveLength(2);
    expect(html).toContain("AED 1,200");
    expect(html).toContain("1.2k");
    const none = renderToStaticMarkup(
      createElement(ChartColumns, {
        label: "By month",
        columns: columns.map((c) => ({ ...c, value: 0 })),
        empty: "No money yet.",
      }),
    );
    expect(text(none)).toBe("No money yet.");
  });

  it("a second bar beside the first is measured against the same highest value, and has its own column in the table", () => {
    const month = (value: number, spent: number) => ({ label: "Sep", value, text: `in ${value}`, second: { value: spent, text: `out ${spent}`, tone: "neutral" as const } }); // prettier-ignore
    const draw = (...columns: ReturnType<typeof month>[]) =>
      renderToStaticMarkup(createElement(ChartColumns, { label: "Both", head: ["Month", "Income", "Expenses"], columns, empty: "None." })); // prettier-ignore
    const html = draw(month(200, 50), month(100, 0));
    expect([...html.matchAll(/style="height:([\d.]+)%"/g)].map((m) => Number(m[1]))).toEqual([100, 25, 50, 0]);
    expect(text(html)).toContain("MonthIncomeExpensesSepin 200out 50");
    expect(text(draw(month(0, 50)))).not.toBe("None."); // a month of expenses alone is no empty chart
  });

  it("a figure of three signs at most stands above its column at any width, a longer one only in a wide chart", () => {
    const draw = (value: number) =>
      renderToStaticMarkup(
        createElement(ChartColumns, {
          label: "By grade",
          empty: "None.",
          columns: [{ label: "7", value, text: String(value) }],
        }),
      );
    expect(draw(120)).not.toContain("hidden @min");
    expect(draw(1200)).toContain("hidden @min-[31rem]:block");
  });

  it("a column's short label stands in while the chart is narrow, and a wide column takes two columns", () => {
    const html = renderToStaticMarkup(
      createElement(ChartColumns, {
        label: "By month",
        empty: "None.",
        columns: [
          { label: "Before Apr", short: "<", wide: true, value: 500, text: "AED 500" },
          { label: "Apr", short: "A", value: 0, text: "AED 0" },
          { label: "May", value: 0, text: "AED 0" },
        ],
      }),
    );
    const labels = html.match(/<li[^>]*data-axis-label[^>]*>.*?<\/li>/g)!;
    expect(labels).toHaveLength(3);
    // the short label shows until the chart is 26rem wide, the full one from there; never both
    expect(labels[0]).toContain('<span class="@min-[26rem]:hidden">&lt;</span>');
    expect(labels[0]).toContain('<span class="hidden @min-[26rem]:inline">Before Apr</span>');
    expect(labels[1]).toContain('<span class="@min-[26rem]:hidden">A</span>');
    expect(text(labels[2]!)).toBe("May"); // no short label: the label as it is
    // the wide column is two columns wide in both rows, so its bar stays over its label
    expect(html.match(/flex-\[2\]/g)).toHaveLength(2);
    expect(html.match(/flex-1/g)).toHaveLength(4);
  });
});
