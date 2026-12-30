import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_TIMEZONE: "Asia/Dubai" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/actions/books", () => ({ settlePayoutAction: async () => ({ ok: true }) }));
import { SettleForm } from "@/components/books/SettleForm";
import type { Waiting } from "@/lib/books/waiting";

/** A5 as it opens: what the field "Amount that arrived" holds. */
function offered(waiting: Waiting[]) {
  const html = renderToStaticMarkup(
    createElement(SettleForm, { institutionId: "i", today: "2027-10-25", waiting, into: [], names: {} }),
  );
  return /<input[^>]*name="arrived"[^>]*>/.exec(html)![0].match(/value="([^"]*)"/)![1];
}

const paid = (item: string, fils: number, feeFils: number | null): Waiting => ({
  item,
  key: "nomod_waiting",
  day: "2027-10-20",
  no: item,
  reference: null,
  fils,
  feeFils,
});

describe("settling a Nomod payout", () => {
  it("offers the payments less the fees Nomod told of", () => {
    expect(offered([paid("a", 93000, 443), paid("b", 87000, 415)])).toBe("1,791.42");
    // no fee known: nothing is guessed
    expect(offered([paid("a", 93000, null)])).toBe("");
  });
});
