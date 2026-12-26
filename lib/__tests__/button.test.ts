import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, buttonVariants } from "@/components/ui/button";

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

  it("buttonVariants() alone (on a Link, no class merge) gives each variant one border colour", () => {
    for (const variant of ["primary", "secondary", "ghost", "ghost-danger", "danger", "link", "icon"] as const) {
      const colours =
        buttonVariants({ variant }).match(/(?<![\w:-])border-(?!l-|r-|t-|b-|x-|y-|\d)[a-z]+[\w/-]*/g) ?? [];
      expect(colours, variant).toHaveLength(1);
    }
  });

  it("sizes: sm 32 px, md 36 px (the default), icon 32 px square; lg is the 44 px comfortable height", () => {
    expect(buttonVariants({ size: "sm" })).toContain("min-h-8");
    expect(buttonVariants({ size: "md" })).toContain("min-h-9");
    expect(buttonVariants()).toContain("min-h-9");
    expect(buttonVariants({ variant: "icon", size: "icon" })).toContain("size-8");
    expect(buttonVariants({ size: "lg" })).toContain("min-h-11");
  });

  it("variants: primary is the default, danger is red, a link is text, finger-high on a phone alone", () => {
    expect(buttonVariants()).toContain("bg-primary");
    expect(buttonVariants({ variant: "danger" })).toContain("text-destructive");
    expect(buttonVariants({ variant: "ghost-danger" })).toContain("text-destructive");
    expect(buttonVariants({ variant: "ghost-danger" })).not.toContain("text-foreground");
    expect(buttonVariants({ variant: "link", size: "sm" })).not.toMatch(/(?<!max-md:)min-h-|px-[1-9]/);
    const html = renderToStaticMarkup(createElement(Button, { variant: "danger", size: "sm" }, "Reject"));
    expect(html).toContain('data-variant="danger"');
    expect(html).toContain('data-size="sm"');
  });
});
