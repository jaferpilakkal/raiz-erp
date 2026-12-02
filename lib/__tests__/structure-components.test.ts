import { createElement as create, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DescriptionList } from "@/components/ui/description-list";
import { FilterBar } from "@/components/ui/filter-bar";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Section } from "@/components/ui/section";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Table } from "@/components/ui/table";

// the components require `children`; the lint rule wants them as arguments, which TypeScript cannot see
const createElement = create as (type: unknown, props: object | null, ...children: unknown[]) => ReactElement;
const html = (type: unknown, props: object | null, ...children: unknown[]) =>
  renderToStaticMarkup(createElement(type, props, ...children));

describe("PageHeader", () => {
  it("puts the actions after the title in the DOM, and the breadcrumb before it", () => {
    const out = html(PageHeader, {
      title: "Students",
      breadcrumb: [{ label: "Fee accounts", href: "/fee-collection" }, { label: "Bilal Sample" }],
      count: 12,
      meta: "Raiz Global",
      actions: createElement("button", null, "Export"),
    });
    expect(out.indexOf("Breadcrumb")).toBeLessThan(out.indexOf("<h1"));
    expect(out.indexOf("<h1")).toBeLessThan(out.indexOf("Export"));
    expect(out).toContain('aria-current="page"');
  });
});

describe("Page", () => {
  it("gives each template its width: lists full, records and the dashboard 1200 px, forms and settings 960 px", () => {
    expect(html(Page, { template: "list" }, "x")).not.toContain("max-w-");
    expect(html(Page, { template: "record" }, "x")).toContain("max-w-[1200px]");
    expect(html(Page, { template: "dashboard" }, "x")).toContain("max-w-[1200px]");
    expect(html(Page, { template: "form" }, "x")).toContain("max-w-[960px]");
    expect(html(Page, { template: "settings", className: "grid" }, "x")).toContain("max-w-[960px]");
  });
});

describe("MetaList", () => {
  it("draws separators between facts, not before the first", () => {
    const out = html(MetaList, null, createElement("span", null, "A"), createElement("span", null, "B"));
    expect(out.match(/&middot;|·/g)).toHaveLength(1);
    expect(out.indexOf("A")).toBeLessThan(out.indexOf("B"));
  });
});

describe("Section", () => {
  it("is named by its title and boxes or sinks only when asked", () => {
    expect(html(Section, { title: "Fees" }, "x")).not.toContain("border-border");
    expect(html(Section, { title: "Fees", surface: "boxed" }, "x")).toContain("border-border");
    expect(html(Section, { title: "Fees", surface: "sunken" }, "x")).toContain("bg-muted");
    expect(html(Section, { title: "Fees" }, "x")).toMatch(/aria-labelledby="([^"]+)".*<h2 id="\1"/);
  });
});

describe("ScopeBar and FilterBar", () => {
  it("label their controls", () => {
    expect(html(ScopeBar, { label: "Scope" }, "x")).toContain('aria-label="Scope"');
    expect(html(FilterBar, { label: "Filter students" }, "x")).toContain('role="search"');
  });
  it("show Clear only while something is applied", () => {
    expect(html(FilterBar, { label: "f", clearHref: "/s" }, "x")).not.toContain("Clear");
    const on = html(FilterBar, { label: "f", applied: ["Grade 1"], clearHref: "/s" }, "x");
    expect(on).toContain("Grade 1");
    expect(on).toContain("Clear");
  });
});

type Row = { id: string; name: string; fee: number | null };
const rows: Row[] = [
  { id: "a", name: "Aisha", fee: 2700 },
  { id: "b", name: "Bilal", fee: null },
];
const columns = [
  { key: "name", header: "Name", cell: (r: Row) => r.name },
  { key: "fee", header: "Fee", type: "money" as const, cell: (r: Row) => r.fee },
];
const base = { label: "Students", columns, rows, rowId: (r: Row) => r.id, empty: "Nobody yet" };

describe("Table", () => {
  it("right-aligns a money column and says (AED) in its header", () => {
    const out = html(Table, base);
    expect(out).toContain("Fee (AED)");
    expect(out).toMatch(/text-right[^>]*>Fee \(AED\)/);
    expect(out).toContain("2,700");
    expect(out).not.toContain("AED 2,700");
  });
  it("has a sticky header and a row count", () => {
    const out = html(Table, base);
    expect(out).toContain("sticky");
    expect(out).toContain("2 rows");
  });
  it("with `select`: row boxes join the bulk form, a blocked row's box is disabled, the bar is hidden until a tick", () => {
    const out = html(Table, {
      ...base,
      bulk: "Approve",
      select: {
        form: "bulk",
        name: (r: Row) => `approve.${r.id}`,
        allLabel: "All",
        blocked: (r: Row) => (r.id === "b" ? "Why" : null),
      },
    });
    expect(out).toContain('form="bulk"');
    expect(out).toContain('name="approve.a"');
    expect(out).toMatch(/<input[^>]*disabled[^>]*name="approve.b"|<input[^>]*name="approve.b"[^>]*disabled/);
    expect(out).toMatch(/hidden=""[^>]*>|<div role="region"[^>]*hidden/);
    expect(out).toContain("0 selected");
  });
  it("renders the bulk bar only with a selection", () => {
    expect(html(Table, { ...base, selected: [], bulk: "Approve" })).not.toContain("Selection");
    const out = html(Table, { ...base, selected: ["a"], bulk: "Approve" });
    expect(out).toContain("1 selected");
    expect(out).toContain("Approve");
    expect(out.indexOf("1 selected")).toBeLessThan(out.indexOf("<table"));
    expect(out).toContain("checked");
  });
  it("shows no selection column unless selectable", () => {
    expect(html(Table, base)).not.toContain('type="checkbox"');
    expect(html(Table, { ...base, selected: [] })).toContain('type="checkbox"');
  });
  it("adds a total row when given totals", () => {
    expect(html(Table, base)).not.toContain("<tfoot");
    expect(html(Table, { ...base, totals: { name: "Total", fee: 2700 } })).toMatch(/<tfoot.*Total/);
  });
  it("shows the empty state instead of the table", () => {
    const out = html(Table, { ...base, rows: [] });
    expect(out).toBe("Nobody yet");
  });
});

describe("DescriptionList", () => {
  it("pairs labels with values and marks a missing value empty", () => {
    const out = html(DescriptionList, {
      items: [
        { label: "Grade", value: "Grade 1" },
        { label: "Class", value: null },
      ],
    });
    expect(out).toContain("<dt");
    expect(out).toContain("Grade 1");
    expect(out).toContain("None");
  });
  it("lays out columns, or label-left when inline", () => {
    const items = [{ label: "A", value: "1" }];
    expect(html(DescriptionList, { items, columns: 2 })).toContain("sm:grid-cols-2");
    expect(html(DescriptionList, { items, inline: true })).toContain("grid-cols-[12rem_1fr]");
  });
});

describe("SegmentedControl", () => {
  const options = [
    { value: "cash", label: "Cash" },
    { value: "card", label: "Card" },
  ];
  it("is a named group of native radios with one checked", () => {
    const out = html(SegmentedControl, { name: "mode", legend: "Payment mode", options, defaultValue: "card" });
    expect(out).toContain("<legend");
    expect(out.match(/type="radio"/g)).toHaveLength(2);
    expect(out.match(/name="mode"/g)).toHaveLength(2);
    expect(out.match(/checked=""/g)).toHaveLength(1);
  });
  it("takes 2 to 5 choices", () => {
    const one = [options[0]];
    const six = Array.from({ length: 6 }, (_, i) => ({ value: `${i}`, label: `${i}` }));
    expect(() => html(SegmentedControl, { name: "m", legend: "l", options: one })).toThrow();
    expect(() => html(SegmentedControl, { name: "m", legend: "l", options: six })).toThrow();
  });
});
