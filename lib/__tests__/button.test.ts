import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";

// `pending` is how every form shows that its action is running (docs/design-system.md → Waiting).
describe("Button", () => {
  it("while pending: disabled, with a hidden spinner before the label, which stays its name", () => {
    const html = renderToStaticMarkup(createElement(Button, { pending: true }, "Save"));
    expect(html).toMatch(/^<button[^>]* disabled=""/);
    const svg = html.match(/<svg[^>]*>/)?.[0] ?? "";
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain("animate-spin");
    expect(html).toMatch(/<\/svg>Save<\/button>$/);
  });

  it("otherwise: enabled, no spinner; asChild passes its one child through untouched", () => {
    expect(renderToStaticMarkup(createElement(Button, null, "Save"))).not.toMatch(/ disabled=""|<svg/);
    const link = renderToStaticMarkup(
      createElement(Button, { asChild: true }, createElement("a", { href: "/x" }, "Go")),
    );
    expect(link).toMatch(/^<a [^>]*href="\/x"[^>]*>Go<\/a>$/);
  });
});
