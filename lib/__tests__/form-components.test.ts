import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Input, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const field = (
  props: { label: string; htmlFor?: string; required?: boolean; hint?: string; error?: string },
  child: React.ReactElement,
) => h(Field, { ...props, children: child });

describe("Field", () => {
  it("wraps its control in the label, so the label names it with or without an id", () => {
    const out = html(field({ label: "Name", htmlFor: "n" }, h(Input, { id: "n", name: "name" })));
    expect(out).toMatch(/<label for="n"[^>]*>.*Name.*<input [^>]*id="n"[^>]*>.*<\/label>/);
    expect(html(field({ label: "Name" }, h(Input, { name: "name" })))).toMatch(/<label[^>]*>.*<input /);
  });

  it("draws the asterisk exactly when required, outside the label and hidden from assistive technology", () => {
    const on = html(field({ label: "Name", required: true }, h(Input, { required: true })));
    // outside the <label>: e2e's getByLabel("Name", { exact: true }) reads aria-hidden text too
    expect(on).toMatch(/<\/label><span aria-hidden="true" class="[^"]*text-destructive">\*<\/span>/);
    expect(html(field({ label: "Name" }, h(Input)))).not.toContain("*");
  });

  it("wires hint and error through aria-describedby; an error also sets aria-invalid", () => {
    const out = html(field({ label: "Phone", hint: "Without the code", error: "Too short" }, h(Input, { name: "p" })));
    const describedBy = out.match(/<input[^>]*aria-describedby="([^"]+)"/)?.[1] ?? "";
    const [hintId, errorId] = describedBy.split(" ");
    expect(out).toContain(`<p id="${hintId}" class="col-span-2 text-xs text-muted-foreground">Without the code</p>`);
    expect(out).toContain(`<p id="${errorId}" class="col-span-2 text-xs text-destructive">Too short</p>`);
    expect(out).toMatch(/<input[^>]*aria-invalid="true"/);
  });

  it("a hint alone describes the control without marking it invalid", () => {
    const out = html(field({ label: "Phone", hint: "Hint" }, h(Input)));
    expect(out).toContain("aria-describedby");
    expect(out).not.toContain(`aria-invalid="`);
  });

  it("keeps a describedby the control already has", () => {
    const out = html(field({ label: "A", hint: "H" }, h(Input, { "aria-describedby": "mine" })));
    expect(out).toMatch(/aria-describedby="mine [^"]+"/);
  });
});

describe("Input, Textarea, Select", () => {
  it("sizes: md 36 px by default, sm 32 px", () => {
    expect(html(h(Input))).toContain("min-h-9");
    expect(html(h(Input, { size: "sm" }))).toContain("min-h-8");
    expect(html(h(Select, { size: "sm" }))).toContain("min-h-8");
  });

  it("a refused control has the red edge through aria-invalid", () => {
    expect(html(h(Input))).toContain("aria-invalid:border-destructive");
    expect(html(h(Textarea))).toContain("aria-invalid:border-destructive");
    expect(html(h(Select))).toContain("aria-invalid:border-destructive");
  });

  it("the className wins over the width and the pass-through props reach the element", () => {
    const out = html(h(Input, { name: "n", defaultValue: "x", className: "w-20" }));
    expect(out).toContain('name="n"');
    expect(out).toContain('value="x"');
    expect(out).toMatch(/class="[^"]*\bw-20\b/);
    expect(out).not.toMatch(/class="[^"]*\bw-full\b/);
  });

  it("Select stays a native select with its options and the system's arrow", () => {
    const out = html(
      h(Select, { name: "s", defaultValue: "b" }, h("option", { value: "a" }, "A"), h("option", { value: "b" }, "B")),
    );
    expect(out).toMatch(/^<select[^>]*name="s"/);
    expect(out).toContain("appearance-none");
    expect(out).toContain("background-image");
    expect(out).toContain('<option value="b" selected="">B</option>');
  });
});

describe("Checkbox, Radio, FileInput", () => {
  it("the native control in a 24 px label with its text beside it", () => {
    const c = html(h(Checkbox, { name: "x", label: "Yes", defaultChecked: true }));
    expect(c).toMatch(
      /^<label[^>]*min-h-6[^>]*><input type="checkbox"[^>]*size-4[^>]*checked=""[^>]*\/><span>Yes<\/span><\/label>$/,
    );
    const r = html(h(Radio, { name: "r", value: "1", label: "One", className: "mr-5" }));
    expect(r).toMatch(/<input type="radio"[^>]*value="1"/);
    expect(r).toContain("mr-5");
  });

  it("without a label, only the input", () => {
    expect(html(h(Checkbox, { "aria-label": "Select row" }))).not.toContain("<span>");
  });

  it("FileInput is a native file input drawn like a secondary button", () => {
    const out = html(h(FileInput, { name: "f", accept: "image/png" }));
    expect(out).toMatch(/^<input type="file"/);
    expect(out).toContain("file:border-input");
    expect(out).toContain('accept="image/png"');
  });
});

describe("DateField", () => {
  it("shows the date as '1 Dec 2026' while the native date input holds the ISO value, name and id", () => {
    const out = html(h(DateField, { name: "on", id: "on", defaultValue: "2026-12-01", required: true }));
    expect(out).toContain(">1 Dec 2026</span>");
    expect(out).toMatch(/<input type="date"[^>]*id="on"[^>]*name="on"|<input type="date"[^>]*name="on"[^>]*id="on"/);
    expect(out).toContain('value="2026-12-01"');
    expect(out).toContain('required=""');
  });

  it("an empty, unfocused date shows the house-format example over the transparent native input", () => {
    const empty = html(h(DateField, { name: "on" }));
    expect(empty).toContain(">e.g. 14 Mar 2021</span>");
    expect(empty).toContain("text-muted-foreground");
    expect(empty).toMatch(/<input type="date"[^>]*class="[^"]*opacity-0/);
    expect(empty).not.toContain("value=");
    const dated = html(h(DateField, { name: "on", defaultValue: "2026-12-01" }));
    expect(dated).not.toContain("e.g.");
    expect(dated).toMatch(/<input type="date"[^>]*class="[^"]*opacity-0/);
  });
});
