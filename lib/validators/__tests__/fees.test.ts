import { describe, expect, it } from "vitest";
import { approveInput, bulkApproveInput, discountInput, feesInput } from "@/lib/validators/fees";

const ID = "6b0e5c8e-1c1d-4a3e-9f6a-2b8c1d2e3f40";
const fail = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.path.join("."));

describe("fee list input (screen 6)", () => {
  it("reads amounts, shown amounts and ✕ ticks by line key", () => {
    const r = feesInput.parse({
      version: "3",
      amount: { tuition: "6300", [ID]: "0" },
      shown: { tuition: "6300", [ID]: "350" },
      remove: { transport: "on" },
    });
    expect(r).toEqual({
      version: 3,
      amount: { tuition: 6300, [ID]: 0 },
      shown: { tuition: 6300, [ID]: 350 },
      remove: ["transport"],
      add: null,
    });
  });

  it("whole dirhams only: commas, fils, minus and blanks are refused", () => {
    for (const v of ["6,500", "6500.5", "-1", "", "1e3", "12345678"])
      expect(feesInput.safeParse({ version: "1", amount: { tuition: v } }).success, v).toBe(false);
  });

  it("refuses unknown keys and line keys that are not tuition, transport or an id", () => {
    expect(feesInput.safeParse({ version: "1", status: "approved" }).success).toBe(false);
    expect(feesInput.safeParse({ version: "1", amount: { registration: "0" } }).success).toBe(false);
    expect(feesInput.safeParse({ version: "1", amount: { "transport:baniyas": "0" } }).success).toBe(false);
  });

  it("reads a later area's transport line by its key (plan M13 decision 1)", () => {
    const key = `transport:${ID}`;
    const r = feesInput.parse({ version: "2", amount: { [key]: "380" }, shown: { [key]: "330" } });
    expect(r.amount).toEqual({ [key]: 380 });
    expect(r.shown).toEqual({ [key]: 330 });
  });

  it("+ Add fee: a one-off needs a name and an amount; a fee type may take its structure amount", () => {
    expect(fail(feesInput.safeParse({ version: "1", addType: "one_off" }))).toEqual(["addLabel", "addAmount"]);
    expect(feesInput.parse({ version: "1", addType: ID, addBasis: "monthly" }).add).toEqual({
      type: ID,
      label: "",
      basis: "monthly",
      amount: null,
    });
    expect(
      feesInput.parse({ version: "1", addType: "one_off", addLabel: " Field trip ", addAmount: "90" }).add,
    ).toEqual({ type: "one_off", label: "Field trip", basis: "one_time", amount: 90 });
    expect(feesInput.parse({ version: "1", addType: "" }).add).toBeNull();
  });
});

describe("officer discount input", () => {
  it("a name with a percent and a flat amount", () => {
    expect(discountInput.parse({ version: "1", name: "Staff child", percent: "5", flat: "100" })).toEqual({
      version: 1,
      name: "Staff child",
      percent: 5,
      flat: 100,
    });
  });
  it("blank percent and flat are 0; all blank clears the discount", () => {
    expect(discountInput.parse({ version: "0", name: "", percent: "", flat: "" })).toEqual({
      version: 0,
      name: null,
      percent: 0,
      flat: 0,
    });
  });
  it("an amount without a name is refused; percent is a whole number up to 100", () => {
    expect(fail(discountInput.safeParse({ version: "1", percent: "5" }))).toEqual(["name"]);
    for (const p of ["101", "5.5", "-5"])
      expect(discountInput.safeParse({ version: "1", name: "X", percent: p }).success, p).toBe(false);
  });
});

describe("approve inputs", () => {
  it("approve carries what the page showed; confirmLink is an explicit tick", () => {
    const seen = { version: "2", fees: '[[["Total fee","9,655"]]]' };
    expect(approveInput.parse(seen)).toEqual({ confirmLink: false, seen: { version: 2, fees: seen.fees } });
    expect(approveInput.parse({ ...seen, confirmLink: "on" }).confirmLink).toBe(true);
    expect(approveInput.safeParse({ ...seen, confirmLink: "yes" }).success).toBe(false);
    expect(approveInput.safeParse({}).success).toBe(false);
  });
  it("bulk approve takes ticked ids only", () => {
    expect(bulkApproveInput.parse({ approve: { [ID]: "on" } })).toEqual([ID]);
    expect(bulkApproveInput.safeParse({ approve: {} }).success).toBe(false);
    expect(bulkApproveInput.safeParse({ approve: { "not-an-id": "on" } }).success).toBe(false);
  });
});
