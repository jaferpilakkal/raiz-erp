import { createElement as create, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DescriptionList } from "@/components/ui/description-list";
import { FilterBar, filtersOn } from "@/components/ui/filter-bar";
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
  it("gives each template its width: lists full, records, the dashboard and settings 1200 px, forms 960 px (settings at the records' width, 13e.7)", () => {
    expect(html(Page, { template: "list" }, "x")).not.toContain("max-w-");
    expect(html(Page, { template: "record" }, "x")).toContain("max-w-[1200px]");
    expect(html(Page, { template: "dashboard" }, "x")).toContain("max-w-[1200px]");
    expect(html(Page, { template: "form" }, "x")).toContain("max-w-[960px]");
    expect(html(Page, { template: "settings", className: "grid" }, "x")).toContain("max-w-[1200px]");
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
  it("is named by its title, drawn as a label with a line and no box, and sinks only when asked", () => {
    expect(html(Section, { title: "Fees" }, "x")).toContain("h-px");
    expect(html(Section, { title: "Fees" }, "x")).not.toMatch(/rounded|border-border/);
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
    const on = html(FilterBar, { label: "f", applied: [{ name: "grade", text: "Grade 1" }], clearHref: "/s" }, "x");
    expect(on).toContain("Grade 1");
    expect(on).toContain("Clear");
  });
  it("gives each filter that is on its own way off, back to the value that means all where there is one", () => {
    const applied = filtersOn([
      ["grade", "Grade 1"],
      ["type", null],
      ["status", "Enrolled", "all"],
    ]);
    expect(applied.map((a) => a.name)).toEqual(["grade", "status"]);
    const out = html(FilterBar, { label: "f", applied }, "x");
    expect(out).toContain('href="?"');
    expect(out).toContain('href="?status=all"');
  });
  it("puts more than two controls, or any beside a search, behind Filters on a phone (ADR-062)", () => {
    const control = (name: string) => createElement("select", { name, key: name });
    const bar = (props: object, ...names: string[]) => html(FilterBar, { label: "f", ...props }, ...names.map(control));
    expect(bar({}, "a", "b")).not.toContain("data-sheet");
    expect(bar({}, "a", "b", "c")).toContain("data-sheet");
    const found = bar({ search: createElement("input", { name: "q" }), applied: [{ name: "q", text: "Aisha" }] }, "a");
    expect(found.indexOf('name="a"')).toBeLessThan(found.indexOf('name="q"'));
    expect(found).not.toContain(" on</span>"); // the search is in its own box, not behind the button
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
  it("has a sticky header; the row count only when asked (a list that can be long)", () => {
    const out = html(Table, base);
    expect(out).toContain("sticky");
    expect(out).not.toContain("2 rows");
    expect(html(Table, { ...base, showCount: true })).toContain("2 rows");
  });
  it("marks the open row, and only it", () => {
    const out = html(Table, { ...base, rowCurrent: (r: Row) => r.id === "b" });
    expect(out.match(/aria-current="true"/g)).toHaveLength(1);
    expect(out).toMatch(/<tr[^>]*aria-current="true"[^>]*bg-accent[^>]*>.*Bilal/);
  });
  it("gives the cells of a figure column digits of one width, not its header", () => {
    const out = html(Table, base);
    expect(out).toMatch(/<td[^>]*tabular-nums/);
    expect(out).not.toMatch(/<th[^>]*tabular-nums/);
  });
  it("with `select`: the box that ticks all is closed when no row can be ticked, open when one can", () => {
    const all = (blocked: (r: Row) => string | null) =>
      html(Table, { ...base, select: { form: "bulk", name: (r: Row) => r.id, allLabel: "All rows", blocked } }).match(
        /<input[^>]*aria-label="All rows"[^>]*>/,
      )![0];
    expect(all(() => "Why")).toMatch(/ disabled=""/);
    expect(all((r) => (r.id === "b" ? "Why" : null))).not.toMatch(/ disabled=""/);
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
  it("puts the test ids on the table and its rows", () => {
    const out = html(Table, { ...base, testId: "tbl", rowTestId: (r: Row) => `row-${r.id}` });
    expect(out).toContain('data-testid="tbl"');
    expect(out).toContain('data-testid="row-a"');
    expect(out).toContain('data-testid="row-b"');
  });
  it("draws a second header line, a caption, no header and no count when asked", () => {
    const out = html(Table, {
      ...base,
      columns: [{ ...columns[0]!, sub: "as signed" }, columns[1]!],
      caption: "AED per grade",
    });
    expect(out).toMatch(/<caption[^>]*>AED per grade/);
    expect(out).toMatch(/Name<span[^>]*>as signed/);
    const bare = html(Table, { ...base, hideHeader: true });
    expect(bare).not.toContain("<thead");
    expect(bare).not.toContain("rows");
    expect(bare).toContain('aria-label="Students"');
  });
  it("lets a cell, or a total, span columns and skips the columns it covers", () => {
    const out = html(Table, {
      ...base,
      columns: [
        columns[0]!,
        { ...columns[1]!, cell: () => ({ span: 2, content: "wide" }) },
        { key: "x", header: "X", cell: () => "hidden" },
      ],
      totals: { name: { span: 3, content: "All three" } },
    });
    expect(out).toContain('colSpan="2"');
    expect(out).toContain("wide");
    expect(out).not.toContain("hidden");
    expect(out).toMatch(/<tfoot[^>]*><tr[^>]*><td[^>]*colSpan="3"[^>]*>All three/);
  });
  it("draws rows after a row and at the end of the body, and shows the table with no rows when given `after`", () => {
    const tr = (t: string) => createElement("tr", null, createElement("td", null, t));
    const out = html(Table, {
      ...base,
      rowAfter: (r: Row) => (r.id === "a" ? tr("note-a") : null),
      after: tr("blank"),
    });
    expect(out.indexOf("note-a")).toBeGreaterThan(out.indexOf("Aisha"));
    expect(out.indexOf("note-a")).toBeLessThan(out.indexOf("Bilal"));
    expect(out.indexOf("blank")).toBeGreaterThan(out.indexOf("Bilal"));
    const none = html(Table, { ...base, rows: [], after: tr("blank") });
    expect(none).toContain("<table");
    expect(none).toContain("blank");
  });
  it("is a list of entries on a phone once it has more than three columns, each cell with its place (ADR-062)", () => {
    expect(html(Table, base)).toContain('data-phone="table"');
    const wide = [
      { key: "no", header: "Adm. no.", phone: "line" as const, cell: () => "RG-1" },
      columns[0]!,
      { ...columns[1]!, phone: undefined },
      { key: "state", header: "Status", type: "status" as const, cell: () => "Enrolled" },
      { key: "do", header: "", type: "actions" as const, cell: () => "Open" },
    ];
    const out = html(Table, { ...base, columns: wide, rows: [rows[0]!] });
    expect(out).toContain('data-phone="list"');
    const cell = (place: string) => out.match(new RegExp(`<td[^>]*data-cell="${place}"[^>]*>(.*?)</td>`))?.[1];
    expect(cell("title")).toBe("Aisha"); // the first column that names no other place
    expect(cell("line")).toBe("RG-1");
    expect(cell("end")).toBe("Enrolled");
    expect(cell("actions")).toBe("Open");
    expect(cell("pair")).toContain("2,700");
    expect(out).toContain('data-label="Fee (AED)"');
  });
  it("carries a person's initials on the title, for a phone's circle (ADR-063)", () => {
    const out = html(Table, { ...base, phone: "list", person: (r: Row) => r.name });
    expect(out).toMatch(
      /<td[^>]*data-cell="title"[^>]*data-initials="A"|<td[^>]*data-initials="A"[^>]*data-cell="title"/,
    );
    expect(html(Table, base)).not.toContain("data-initials");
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
  it("lets a long label wrap on a phone, so that its value keeps its room", () => {
    const value = "The day after the office approves it";
    const of = (label: string) => html(DescriptionList, { items: [{ label, value }] });
    expect(of("Address")).toMatch(/<dt[^>]*shrink-0/);
    expect(of("Home area, address, transport, pick-up point")).not.toMatch(/<dt[^>]*shrink-0/);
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
  it("takes 2 to 6 choices", () => {
    const one = [options[0]];
    const seven = Array.from({ length: 7 }, (_, i) => ({ value: `${i}`, label: `${i}` }));
    expect(() => html(SegmentedControl, { name: "m", legend: "l", options: one })).toThrow();
    expect(() => html(SegmentedControl, { name: "m", legend: "l", options: seven })).toThrow();
  });
});
