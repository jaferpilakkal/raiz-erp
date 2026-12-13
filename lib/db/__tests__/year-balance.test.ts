import { describe, expect, it } from "vitest";
import { yearBalance } from "../year-balance";

describe("yearBalance", () => {
  it("Pending now + Still to come − overpaid is the year balance (Term 2 overpaid by 330)", () => {
    // terms 1 and 2 paid in full, then Term 2 fell by 330; Term 3 not yet due
    const b = yearBalance([
      { n: 1, total: 1200, paid: 1200, due: true },
      { n: 2, total: 1000, paid: 1330, due: true },
      { n: 3, total: 1600 + 1070, paid: 0, due: false },
    ]);
    expect(b.overpaid).toBe(330);
    expect(b.overpaidTerms).toEqual([2]);
    expect(b.dueNow + b.toCome).toBe(2670);
    expect(b.dueNow + b.toCome - b.overpaid).toBe(b.balance);
  });

  it("the fixture: 2,940 still owed less 330 overpaid is the 2,610 balance", () => {
    const b = yearBalance([
      { n: 1, total: 0, paid: 330, due: true },
      { n: 2, total: 1470, paid: 0, due: true },
      { n: 3, total: 1470, paid: 0, due: false },
    ]);
    expect(b.dueNow + b.toCome).toBe(2940);
    expect(b.balance).toBe(2610);
    expect(b.dueNow + b.toCome - b.overpaid).toBe(2610);
  });

  it("two terms overpaid: both named, both counted", () => {
    const b = yearBalance([
      { n: 1, total: 900, paid: 1200, due: true },
      { n: 2, total: 800, paid: 1000, due: true },
      { n: 3, total: 1500, paid: 0, due: false },
    ]);
    expect(b.overpaid).toBe(500);
    expect(b.overpaidTerms).toEqual([1, 2]);
    expect(b.dueNow + b.toCome - b.overpaid).toBe(b.balance);
  });

  it("nothing overpaid: no figure and no term", () => {
    const b = yearBalance([
      { n: 1, total: 500, paid: 200, due: true },
      { n: 2, total: 500, paid: 0, due: false },
      { n: 3, total: 500, paid: 0, due: false },
    ]);
    expect(b.overpaid).toBe(0);
    expect(b.overpaidTerms).toEqual([]);
    expect(b.balance).toBe(1300);
  });
});
