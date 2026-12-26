/* eslint-disable react/no-children-prop -- createElement types `children` as a prop on these components */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Count } from "@/components/ui/count";
import { Flags } from "@/components/ui/flags";
import { CHECK_ROLE, FLAG_ORDER, FLAG_ROLE, ROLES, STATUS_ROLE, TERM_ROLE } from "@/components/ui/status-roles";
import { Tag } from "@/components/ui/tag";
import { FLAG_LABEL } from "@/lib/applications/flags";
import { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";
import type { TermState } from "@/lib/fees/terms";

const text = (html: string) => html.replace(/<[^>]*>/g, "");

describe("the status table (plan 4.5)", () => {
  it("every application and enrolment status, student status and flag has a role", () => {
    for (const k of [...Object.keys(STATUS_LABEL), ...Object.keys(STUDENT_STATUS_LABEL)])
      expect(ROLES, k).toContain(STATUS_ROLE[k as keyof typeof STATUS_ROLE]);
    for (const k of Object.keys(FLAG_LABEL)) expect(ROLES, k).toContain(FLAG_ROLE[k as keyof typeof FLAG_ROLE]);
    expect([...FLAG_ORDER].sort()).toEqual(Object.keys(FLAG_LABEL).sort());
  });

  it("every term state is a role or, for Not due and the dash, deliberately none", () => {
    const states: Record<TermState, true> = {
      "—": true,
      "Not due": true,
      Unpaid: true,
      "Part paid": true,
      Paid: true,
      Overpaid: true,
    };
    for (const s of Object.keys(states)) expect(s in TERM_ROLE, s).toBe(true);
    expect(Object.keys(TERM_ROLE).sort()).toEqual(Object.keys(states).sort());
    expect(
      Object.entries(TERM_ROLE)
        .filter(([, r]) => r === null)
        .map(([s]) => s)
        .sort(),
    ).toEqual(["Not due", "—"]);
    for (const r of Object.values(TERM_ROLE)) if (r) expect(ROLES).toContain(r);
  });

  it("Rejected is the only application status on danger", () => {
    const danger = Object.keys(STATUS_LABEL).filter((k) => STATUS_ROLE[k as keyof typeof STATUS_LABEL] === "danger");
    expect(danger).toEqual(["rejected"]);
    expect(STATUS_ROLE.withdrawn).toBe("neutral");
  });

  it("Submitted and Approved are never drawn in one role (the office's step, then the coordinator's)", () => {
    expect(STATUS_ROLE.submitted).toBe("neutral");
    expect(STATUS_ROLE.approved).toBe("info");
    expect(STATUS_ROLE.submitted).not.toBe(STATUS_ROLE.approved);
  });

  it("checks: good values success, taken and expired danger", () => {
    for (const k of ["Unique", "Valid", "Pass"] as const) expect(CHECK_ROLE[k]).toBe("success");
    for (const k of ["Taken", "Expired"] as const) expect(CHECK_ROLE[k]).toBe("danger");
  });
});

describe("Badge", () => {
  it("a hidden dot in the role's colour, then the words", () => {
    const html = renderToStaticMarkup(createElement(Badge, { role: "danger", testId: "x", children: "Rejected" }));
    expect(html).toContain('data-testid="x"');
    expect(html).toMatch(/<span aria-hidden="true" class="[^"]*bg-status-danger-dot[^"]*"><\/span>Rejected<\/span>$/);
    expect(text(html)).toBe("Rejected");
  });
  it("each role has its own dot", () => {
    for (const r of ROLES)
      expect(renderToStaticMarkup(createElement(Badge, { role: r, children: "x" }))).toContain(`bg-status-${r}-dot`);
  });
});

describe("Tag, Count", () => {
  it("Tag is outlined with 4 px corners and 12 px type", () => {
    const html = renderToStaticMarkup(createElement(Tag, { children: "Current" }));
    for (const c of ["border", "rounded-sm", "text-xs"]) expect(html).toContain(c);
    expect(text(html)).toBe("Current");
  });
  it("Count keeps the typeface's own digits: it stands alone, not in a column", () => {
    const html = renderToStaticMarkup(createElement(Count, { children: 3 }));
    expect(html).not.toContain("tabular-nums");
    expect(text(html)).toBe("3");
  });
});

describe("Alert", () => {
  it("a refusal is role=alert and focusable; a note is neither", () => {
    const refusal = renderToStaticMarkup(createElement(Alert, { tone: "danger", refusal: true, children: "No" }));
    expect(refusal).toContain('role="alert"');
    expect(refusal).toContain('tabindex="-1"');
    const note = renderToStaticMarkup(createElement(Alert, { tone: "warning", children: "Check" }));
    expect(note).not.toMatch(/role=|tabindex/);
  });
  it("takes its colours from the tone", () => {
    for (const r of ROLES) {
      const html = renderToStaticMarkup(createElement(Alert, { tone: r, children: "x" }));
      expect(html).toContain(`bg-status-${r}-soft`);
      expect(html).toContain(`text-status-${r}-text`);
    }
  });
});

describe("Flags cell", () => {
  it("names the most severe flag and offers the rest behind a button anyone can reach", () => {
    const html = renderToStaticMarkup(
      createElement(Flags, { flags: ["photo_missing", "duplicate", "emirates_id_expired"] }),
    );
    expect(html).toContain(FLAG_LABEL[FLAG_ORDER[0]]);
    expect(html).toMatch(/<button[^>]*aria-label="2 more flags"[^>]*>\+2<\/button>/);
  });

  it("shows the empty dash without flags, and leaves out Sibling to verify on a list with a Sibling column", () => {
    const dash =
      '<span data-empty="true" class="relative text-muted-foreground"><span aria-hidden="true">\u2013</span><span class="sr-only">None</span></span>';
    expect(renderToStaticMarkup(createElement(Flags, { flags: [] }))).toBe(dash);
    expect(renderToStaticMarkup(createElement(Flags, { flags: ["sibling_to_verify"], withoutSibling: true }))).toBe(
      dash,
    );
  });
});
