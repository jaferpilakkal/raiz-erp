import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_TIMEZONE: "Asia/Dubai" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/actions/books", () => ({ settlePayoutAction: async () => ({ ok: true }) }));
import { SettleForm } from "@/components/books/SettleForm";
import type { Waiting } from "@/lib/books/waiting";

const html = (waiting: Waiting[]) =>
  renderToStaticMarkup(createElement(SettleForm, { institutionId: "i", today: "2027-10-25", waiting, into: [] }));
/** A5 as it opens: what the field "Amount received" holds. */
const offered = (waiting: Waiting[]) =>
  /<input[^>]*name="arrived"[^>]*>/.exec(html(waiting))![0].match(/value="([^"]*)"/)![1];

const paid = (item: string, fils: number, feeFils: number | null, more: Partial<Waiting> = {}): Waiting => ({
  item,
  key: "nomod_waiting",
  day: "2027-10-20",
  no: `RLC-${item}`,
  reference: null,
  student: `Pupil ${item} Example`,
  className: "Grade 2 A",
  fils,
  feeFils,
  ...more,
});
/** Each box as it opens, by its name. */
const boxes = (waiting: Waiting[]) =>
  [...html(waiting).matchAll(/<input type="checkbox"[^>]*>(?:<span>(.*?)<\/span>)?/g)].map(([tag, label]) => [
    /aria-label="([^"]*)"/.exec(tag)?.[1] ?? label!.replace(/<[^>]*>/g, ""),
    /checked=""/.test(tag),
  ]);

describe("settling", () => {
  it("offers the payments less the fees Nomod told of", () => {
    expect(offered([paid("a", 93000, 443), paid("b", 87000, 415)])).toBe("1,791.42");
    // a fee not known: nothing is guessed
    expect(offered([paid("a", 93000, null)])).toBe("");
    expect(offered([paid("a", 93000, 443), paid("b", 87000, null)])).toBe("");
  });

  it("lists every payment with its own tick, a day's tick and All, the oldest day ticked", () => {
    const waiting = [paid("a", 100, null), paid("b", 200, null), paid("c", 300, null, { day: "2027-10-21" })];
    expect(boxes(waiting)).toEqual([
      ["All", false],
      ["20 Oct 2027", true],
      ["21 Oct 2027", false],
      ["Select RLC-a", true],
      ["Select RLC-b", true],
      ["Select RLC-c", false],
    ]);
    expect(html(waiting)).toContain("Pupil a Example");
    expect(html(waiting)).toContain("Grade 2 A");
    expect(html(waiting)).toContain("Total, 2 selected");
    expect(html(waiting)).toContain("Nomod charges");
  });

  it("ticks cheques one by one, each with its number, and offers them only when there are any", () => {
    const cheque = { key: "cheque_waiting", reference: "000123" } as const;
    const cheques = [paid("a", 100, null, cheque), paid("b", 200, null, { ...cheque, day: "2027-10-21" })];
    expect(boxes(cheques).map(([name]) => name)).toEqual(["Select RLC-a", "Select RLC-b"]);
    expect(html(cheques)).toContain("RLC-a, cheque 000123");
    expect(html(cheques)).toContain(">Cheques<");
    expect(html([paid("a", 100, null)])).not.toContain(">Cheques<");
  });

  it("marks what waits more than 5 days, and money to give back", () => {
    expect(html([paid("a", 100, null)])).not.toContain("Late");
    expect(html([paid("a", 100, null, { day: "2027-10-19" })])).toContain("Late");
    expect(html([paid("a", -100, null, { day: "2027-10-19" })])).toContain("Refund");
  });
});
