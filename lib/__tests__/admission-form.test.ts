import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdmissionForm } from "@/components/AdmissionForm";
import type { AdmissionOptions } from "@/lib/db/admission-options";
import { applicationFields } from "@/lib/validators/application";

// The parent form's required fields and its asterisks against the zod schema the server checks (stage 12.1): a field
// the schema needs must be required in the form and marked, and nothing else may be.
const options: AdmissionOptions = {
  institutions: [{ id: "11111111-1111-4111-8111-111111111111", name: "Raiz Global", years: ["2027-2028"] }],
  programs: [
    {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Raiz Buds",
      institutionId: "11111111-1111-4111-8111-111111111111",
    },
  ],
  grades: [
    { id: "44444444-4444-4444-8444-444444444444", name: "KG-1", programId: "33333333-3333-4333-8333-333333333333" },
  ],
  areas: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      name: "Baniyas",
      institutionId: "11111111-1111-4111-8111-111111111111",
    },
  ],
};
const html = renderToStaticMarkup(h(AdmissionForm, { action: async () => undefined, options }));

/** The names of the controls that carry `required`. */
const requiredInForm = new Set(
  [...html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => /\srequired(=|\s|>)/.test(tag))
    .map((tag) => tag.match(/\sname="([^"]+)"/)?.[1] ?? ""),
);

/** What the schema refuses when nothing is sent: its required fields. */
const requiredInSchema = new Set(applicationFields.safeParse({}).error?.issues.map((i) => String(i.path[0])) ?? []);

describe("the admission form against the schema", () => {
  it("requires exactly the fields the schema requires", () => {
    expect([...requiredInForm].sort()).toEqual([...requiredInSchema].sort());
    expect(requiredInSchema.size).toBeGreaterThan(0);
  });

  it("draws one required mark for each of them, and no other", () => {
    const marks = html.match(/aria-hidden="true" class="[^"]*text-destructive">\*<\/span>/g) ?? [];
    expect(marks).toHaveLength(requiredInSchema.size);
  });

  it("has a control for every schema field it asks (no field added or dropped)", () => {
    for (const name of requiredInSchema) expect(html).toContain(`name="${name}"`);
  });
});

describe("School year (screen 3, v1.1): asked only while the institution has two open", () => {
  const GLOBAL = "11111111-1111-4111-8111-111111111111";
  const draw = (years: Record<string, string[]>, institutionId?: string) =>
    renderToStaticMarkup(
      h(AdmissionForm, {
        action: async () => undefined,
        initial: institutionId ? { institutionId } : undefined,
        options: { ...options, institutions: Object.entries(years).map(([id, y]) => ({ id, name: id, years: y })) },
      }),
    );
  const asked = (html: string) => /<select[^>]*name="year"/.test(html);
  const other = "22222222-2222-4222-8222-222222222222";

  it("one open: not asked, and its name goes with the form", () => {
    expect(asked(html)).toBe(false);
    expect(html).toContain('<input type="hidden" name="year" value="2027-2028"/>');
  });
  it("two open: asked first, above Institution, and required", () => {
    const two = draw({ [GLOBAL]: ["2027-2028", "2028-2029"] });
    expect(asked(two)).toBe(true);
    expect(two.indexOf('name="year"')).toBeLessThan(two.indexOf('name="institutionId"'));
    expect(two).toContain("2028–2029");
  });
  it("follows the institution chosen: the one with two asks, the one with one does not", () => {
    const years = { [GLOBAL]: ["2027-2028"], [other]: ["2027-2028", "2028-2029"] };
    expect(asked(draw(years, other))).toBe(true);
    expect(asked(draw(years, GLOBAL))).toBe(false);
    expect(asked(draw(years))).toBe(false); // none chosen yet: only a year open at both is certain
  });
});
