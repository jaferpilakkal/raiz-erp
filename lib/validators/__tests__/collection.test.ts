import { describe, expect, it } from "vitest";
import {
  cancelInput,
  carryInput,
  refundInput,
  collectInput,
  discountInput,
  feeLinesInput,
  parseCollectionFilters,
} from "../collection";

const ID = "6b1c1f0e-5a3e-4c55-8d1d-2f3a4b5c6d7e";

describe("parseCollectionFilters", () => {
  it("drops the blanks an All picker sends; no payment filter is Pending (the owner, 9 Dec 2026)", () => {
    expect(parseCollectionFilters({ institution: "", grade: "", division: "", term: "", payment: "" })).toEqual({
      payment: "pending",
    });
    expect(parseCollectionFilters({})).toEqual({ payment: "pending" });
    expect(parseCollectionFilters({ payment: "all" })).toEqual({ payment: "all" });
  });
  it("reads good values, takes the first of a repeated one, ignores bad ones", () => {
    expect(
      parseCollectionFilters({ institution: ID, payment: "paid", term: "2", grade: "x", division: [ID, "y"] }),
    ).toEqual({ institutionId: ID, payment: "paid", term: 2, divisionId: ID });
    expect(parseCollectionFilters({ term: "4", payment: "nope" })).toEqual({ payment: "pending" });
  });
});

describe("collectInput amount", () => {
  const ok = { enrolmentId: ID, mode: "cash", receivedOn: "2027-11-15" };
  it("is whole dirhams as typed, like the fee screens", () => {
    for (const good of ["1622", " 350 ", 1622, "9999999"])
      expect(collectInput.safeParse({ ...ok, amount: good }).data?.amount).toBe(Number(good));
    for (const bad of ["1e3", "0x3E8", "1622.0", "-5", "", "0", "10000000", "1,622", 1.5, 0])
      expect(collectInput.safeParse({ ...ok, amount: bad }).success, String(bad)).toBe(false);
  });
  it("says why a fils amount is refused, not just 'Invalid input' (UAT finding F5)", () => {
    for (const fils of ["100.50", 100.5])
      expect(collectInput.safeParse({ ...ok, amount: fils }).error?.issues[0]?.message).toBe(
        "Whole dirhams only, like 350",
      );
  });
  it("distinguishes large amounts and overlong references from invalid digits", () => {
    for (const amount of ["10000000", "99999999", "9".repeat(400)])
      expect(collectInput.safeParse({ ...ok, amount }).error?.issues[0]?.message).toBe("That is too large");
    const payment = { ...ok, amount: "350", mode: "pos" };
    expect(collectInput.safeParse({ ...payment, reference: "a".repeat(100) }).success).toBe(true);
    expect(collectInput.safeParse({ ...payment, reference: "a".repeat(101) }).error?.issues[0]?.message).toBe(
      "Use at most 100 characters for the reference",
    );
  });
  it("a cheque is taken with its number, and never pays a refund (M17)", () => {
    const cheque = { ...ok, amount: "350", mode: "cheque" };
    expect(collectInput.safeParse(cheque).success).toBe(false);
    expect(collectInput.safeParse({ ...cheque, reference: "000123" }).success).toBe(true);
    const refund = {
      enrolmentId: ID,
      term: 1,
      amount: 350,
      refundedOn: "2027-11-15",
      reference: "000123",
      reason: "Left",
    };
    expect(refundInput("2027-11-15").safeParse({ ...refund, mode: "cheque" }).success).toBe(false);
    expect(refundInput("2027-11-15").safeParse({ ...refund, mode: "pos" }).success).toBe(true);
  });
});

describe("feeLinesInput and discountInput", () => {
  it("refuses an amount F2 could not read (an empty box is sent as NaN, never as 0)", () => {
    expect(feeLinesInput.safeParse({ ...base, rows: [{ id: ID, amount: NaN }] }).success).toBe(false);
  });

  const base = { enrolmentId: ID, version: 3 };
  it("takes only the changes, with the reason trimmed", () => {
    const r = feeLinesInput.parse({ ...base, rows: [{ id: ID, mask: 959 }], reason: "  away in December " });
    expect(r).toMatchObject({ rows: [{ id: ID, mask: 959 }], reason: "away in December" });
    expect(feeLinesInput.parse(base)).toMatchObject({ rows: [], reason: "" });
  });
  it("refuses a mask that is none, figures past the longest year, fils, a stray key and a reason over 300", () => {
    for (const bad of [
      { rows: [{ id: ID, mask: 2 ** 31 }] },
      { rows: [{ id: ID, figures: [] }] },
      { rows: [{ id: ID, figures: Array(32).fill(null) }] },
      { rows: [{ id: ID, mask: -1 }] },
      { rows: [{ id: ID, amount: 12.5 }] },
      { rows: [{ id: ID, amount: "12" }] },
      { rows: [{ id: "nope", mask: 1 }] },
      { rows: [{ id: ID, price: 1 }] },
      { extra: 1 },
      { reason: "x".repeat(301) },
      { version: -1 },
    ])
      expect(feeLinesInput.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("one add: a particular, nothing else (transport is Transportation's)", () => {
    expect(
      feeLinesInput.safeParse({ ...base, add: { type: "particular", label: " Trip ", basis: "monthly", amount: 50 } })
        .data?.add,
    ).toEqual({
      type: "particular",
      label: "Trip",
      basis: "monthly",
      amount: 50,
    });
    for (const add of [
      { type: "particular", label: "", basis: "one_time", amount: 5 },
      { type: "particular", label: "Trip", basis: "weekly", amount: 5 },
      { type: "particular", label: "Trip", basis: "one_time", amount: 0 },
      { type: "transport", areaId: ID },
      { type: "fee_type", id: ID },
    ])
      expect(feeLinesInput.safeParse({ ...base, add }).success, JSON.stringify(add)).toBe(false);
  });
  it("the discount: a name unless there is nothing off, a percent to 100, whole dirhams", () => {
    expect(discountInput.parse({ ...base })).toMatchObject({ name: "", percent: 0, flat: 0 });
    expect(discountInput.parse({ ...base, name: " Staff child ", percent: 5, flat: 100 })).toMatchObject({
      name: "Staff child",
    });
    for (const bad of [
      { percent: 5 },
      { flat: 100 },
      { name: "A", percent: 101 },
      { name: "A", percent: 2.5 },
      { name: "A", flat: 1.5 },
    ])
      expect(discountInput.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("carryInput, refundInput and cancelInput", () => {
  const ok = {
    enrolmentId: ID,
    term: 2,
    amount: 760,
    refundedOn: "2027-11-16",
    mode: "account_transfer",
    reference: "TRF 90417",
    reason: " Transport not used ",
  };
  const refund = refundInput("2027-11-16");
  it("carries from Term 1 or 2 only", () => {
    expect(carryInput.safeParse({ enrolmentId: ID, term: 2, amount: 760 }).success).toBe(true);
    expect(carryInput.safeParse({ enrolmentId: ID, term: 3, amount: 760 }).success).toBe(false);
    expect(carryInput.safeParse({ enrolmentId: ID, term: "1", amount: 760 }).data?.term).toBe(1); // a form posts text
    expect(carryInput.safeParse({ enrolmentId: ID, term: 2 }).success).toBe(false); // the confirmed figure is needed
  });
  it("takes a good refund and trims the reason", () => {
    expect(refund.safeParse(ok).data?.reason).toBe("Transport not used");
    expect(refund.safeParse({ ...ok, mode: "cash", reference: "" }).success).toBe(true);
    expect(refund.safeParse({ ...ok, amount: "760" }).data?.amount).toBe(760);
  });
  it("refuses what cannot be refunded", () => {
    for (const bad of [
      { amount: 0 },
      { amount: 1.5 },
      { refundedOn: "2027-11-17" },
      { mode: "pos", reference: "" },
      { reason: "   " },
      { reason: "x".repeat(301) },
      { term: 4 },
    ])
      expect(refund.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("cancels with a reason", () => {
    expect(cancelInput.safeParse({ paymentId: ID, reason: " Wrong amount typed " }).data?.reason).toBe(
      "Wrong amount typed",
    );
    expect(cancelInput.safeParse({ paymentId: ID, reason: " " }).success).toBe(false);
  });
});
