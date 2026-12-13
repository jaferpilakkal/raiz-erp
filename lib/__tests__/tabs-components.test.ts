import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/masters/grades" }));
vi.mock("@/components/LinkPending", () => ({ LinkPending: () => null }));
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";

// children go as the third argument; the props type asks for them, so the props are widened
const es = (props: { action?: React.ReactNode; centered?: boolean }, text: string) =>
  createElement(EmptyState as React.FC<typeof props>, props, text);
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("Tabs", () => {
  const items = [
    { href: "/masters", label: "Institutions" },
    { href: "/masters/grades", label: "Grades" },
    { href: null, label: "Letter" },
  ];
  it("marks the tab whose href is the current path, and only that one", () => {
    const out = html(createElement(Tabs, { items }));
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-current="page"[^>]*>Grades</);
  });
  it("an explicit current wins over the path; a null href is a span, not a link", () => {
    const out = html(createElement(Tabs, { items: [{ ...items[0]!, current: true }, items[1]!, items[2]!] }));
    expect(out).toMatch(/aria-current="page"[^>]*>Institutions</);
    expect(out.match(/<a /g)).toHaveLength(2);
    expect(out).toContain('aria-disabled="true"');
  });
  it("carries a Count and never a scroll box", () => {
    const out = html(createElement(Tabs, { items: [{ href: "/a", label: "All", count: 12 }], label: "Status" }));
    expect(out).toContain("tabular-nums");
    expect(out).toContain(">12<");
    expect(out).toContain('aria-label="Status"');
    expect(out).not.toContain("overflow-x");
  });
});

describe("EmptyState", () => {
  it("is one muted sentence", () => {
    const out = html(es({}, "No payments yet."));
    expect(out).toContain('text-sm text-muted-foreground">No payments yet.</p>');
    expect(out).not.toContain("<img");
  });
  it("shows an action after the sentence when given one", () => {
    const out = html(es({ action: createElement("button", null, "Add") }, "No grades yet"));
    expect(out.indexOf("No grades yet")).toBeLessThan(out.indexOf("<button>"));
  });
  it("centered is for a whole empty list: the pale root mark over the sentence", () => {
    expect(html(es({ centered: true }, "x"))).toMatch(/text-center.*mark-lilac/);
  });
});
