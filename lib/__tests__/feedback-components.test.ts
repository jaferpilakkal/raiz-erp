import { createElement as create, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Help, Hint } from "@/components/ui/help";
import { toast, Toaster, TOAST_MS } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";

// the components require `children`; the lint rule wants them as arguments, which TypeScript cannot see
const createElement = create as (type: unknown, props: object | null, ...children: unknown[]) => ReactElement;

describe("Tooltip", () => {
  it("makes its one child the trigger and keeps the child's own name", () => {
    const html = renderToStaticMarkup(
      createElement(
        Tooltip,
        { content: "Unlock to change" },
        createElement("button", { "aria-label": "Unlock Father" }),
      ),
    );
    expect(html).toContain('aria-label="Unlock Father"');
    expect(html).toContain('data-state="closed"');
    expect(html).not.toContain("Unlock to change"); // the text exists only while it shows
  });
});

describe("Hint and Help", () => {
  it("are a button named for what they explain, with the mark hidden from readers", () => {
    const hint = renderToStaticMarkup(createElement(Hint, { label: "the fee plan" }, "Each enrolment has its own."));
    expect(hint).toContain('type="button"');
    expect(hint).toContain('aria-label="About the fee plan"');
    expect(hint).toContain('<span aria-hidden="true">?</span>');
    const help = renderToStaticMarkup(createElement(Help, { label: "terms" }, "Longer help."));
    expect(help).toContain('aria-label="Help: terms"');
    expect(help).toContain('aria-haspopup="dialog"');
    expect(help).toContain('aria-expanded="false"');
  });
});

describe("Toast", () => {
  it("leaves after 5 seconds, and shows nothing until something is said", () => {
    expect(TOAST_MS).toBe(5000);
    const empty = renderToStaticMarkup(createElement(Toaster, null));
    expect(empty).toContain('aria-live="polite"'); // the live region is there before any toast
    expect(empty).not.toContain("Dismiss");
    expect(empty).not.toContain('role="status"');
    expect(() => toast("Done.")).not.toThrow();
  });
});
