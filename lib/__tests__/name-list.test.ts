import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NameList } from "@/components/ui/name-list";

const html = (names: string[], count?: boolean) => renderToStaticMarkup(h(NameList, { names, noun: "grade", count }));

describe("NameList (stage 10: names in a cell)", () => {
  it("shows up to three names as tags", () => {
    const out = html(["Grade 1", "Grade 2", "Grade 3"]);
    expect(out.match(/Grade \d/g)).toEqual(["Grade 1", "Grade 2", "Grade 3"]);
    expect(out).not.toContain("3 grades");
  });

  it("shows more than three, or any number when asked, as a count", () => {
    expect(html(["A", "B", "C", "D"])).toContain("4 grades");
    expect(html(["Grade 1"], true)).toContain("1 grade<");
    expect(html(["Grade 1"], true)).not.toContain("1 grades");
  });

  it("shows the empty mark for no names", () => {
    expect(html([])).toContain("–");
  });
});
