import { createElement as create, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Help, Hint } from "@/components/ui/help";
import { dismissToast, holdToast, resumeToast, toast, Toaster, toastItems, TOAST_MS } from "@/components/ui/toast";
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

describe("Toast lifecycle", () => {
  const shown = (id: number) => toastItems().some((i) => i.id === id);

  it("leaves after 5 seconds", () => {
    vi.useFakeTimers();
    const id = toast("Status updated.");
    expect(shown(id)).toBe(true);
    vi.advanceTimersByTime(TOAST_MS - 1);
    expect(shown(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown(id)).toBe(false);
    vi.useRealTimers();
  });

  it("stays while held (hover or focus) and gets its 5 seconds again when let go", () => {
    vi.useFakeTimers();
    const id = toast("Division A created.");
    vi.advanceTimersByTime(4000);
    holdToast(id, "hover");
    vi.advanceTimersByTime(60_000);
    expect(shown(id)).toBe(true);
    resumeToast(id, "hover");
    vi.advanceTimersByTime(TOAST_MS - 1);
    expect(shown(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown(id)).toBe(false);
    vi.useRealTimers();
  });

  it("goes at once on Dismiss, and a later let-go brings nothing back", () => {
    vi.useFakeTimers();
    const id = toast("Done.");
    const other = toast("Allocated 2 to A.");
    dismissToast(id);
    expect(shown(id)).toBe(false);
    expect(shown(other)).toBe(true);
    resumeToast(id, "focus");
    vi.advanceTimersByTime(TOAST_MS);
    expect(shown(id)).toBe(false);
    expect(shown(other)).toBe(false);
    vi.useRealTimers();
  });

  it("stays while focus is still inside after the pointer leaves, and the other way round", () => {
    vi.useFakeTimers();
    const id = toast("Status updated.");
    holdToast(id, "focus");
    holdToast(id, "hover");
    resumeToast(id, "hover"); // the pointer leaves; the Dismiss button still has focus
    vi.advanceTimersByTime(60_000);
    expect(shown(id)).toBe(true);
    holdToast(id, "hover");
    resumeToast(id, "focus"); // focus leaves; the pointer is still on it
    vi.advanceTimersByTime(60_000);
    expect(shown(id)).toBe(true);
    resumeToast(id, "hover"); // neither now
    vi.advanceTimersByTime(TOAST_MS);
    expect(shown(id)).toBe(false);
    vi.useRealTimers();
  });
});
