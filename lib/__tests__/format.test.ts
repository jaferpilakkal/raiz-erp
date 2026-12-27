import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_TIMEZONE: "Asia/Dubai" }) }));
import {
  EMPTY,
  dirhamsInWords,
  filsInWords,
  formatAdmissionType,
  formatClass,
  formatDate,
  formatDay,
  formatDateTime,
  formatDiscount,
  formatFils,
  formatGrade,
  formatIban,
  formatMoney,
  formatPhone,
  formatSeats,
  formatTrn,
  paidAtCounter,
  formatYear,
  oldestNote,
  initials,
  isFull,
} from "../format";

describe("dirhamsInWords", () => {
  it.each([
    [1292, "One thousand two hundred ninety-two dirhams only"],
    [1, "One dirham only"],
    [100, "One hundred dirhams only"],
    [1000, "One thousand dirhams only"],
    [10000, "Ten thousand dirhams only"],
    [100000, "One hundred thousand dirhams only"],
    [1000000, "One million dirhams only"],
    [19, "Nineteen dirhams only"],
    [40, "Forty dirhams only"],
    [9999999, "Nine million nine hundred ninety-nine thousand nine hundred ninety-nine dirhams only"],
  ])("%i", (n, words) => expect(dirhamsInWords(n)).toBe(words));

  it.each([0, -1, 1.5, 10_000_000])("refuses %s", (n) => expect(() => dirhamsInWords(n)).toThrow());
});

describe("filsInWords", () => {
  it.each([
    [167667, "One thousand six hundred seventy-six dirhams and sixty-seven fils only"],
    [950000, "Nine thousand five hundred dirhams only"],
    [100, "One dirham only"],
    [5, "Zero dirhams and five fils only"],
    [0, "Zero dirhams only"],
  ])("%i", (n, words) => expect(filsInWords(n)).toBe(words));
});

describe("formatFils", () => {
  it.each([
    [154476, "1,544.76"],
    [5, "0.05"],
    [100, "1.00"],
    [0, "0.00"],
  ])("%i", (f, s) => expect(formatFils(f)).toBe(s));
});

describe("formatDay", () => {
  it("names the weekday and the month in full: the day under a dashboard's title", () => {
    expect(formatDay("2027-10-25")).toBe("Monday 25 October 2027");
    expect(formatDay("2026-12-21")).toBe("Monday 21 December 2026");
    expect(formatDay("2027-01-03")).toBe("Sunday 3 January 2027");
  });
});

describe("formatDate", () => {
  it.each([
    ["2027-09-07", "7 Sep 2027"], // the runtime's en-GB says "Sept" on some Node versions
    ["2028-01-01", "1 Jan 2028"],
    ["2027-11-15", "15 Nov 2027"],
    ["2027-06-30", "30 Jun 2027"],
    ["2027-12-31T20:00:00Z", "31 Dec 2027"],
  ])("%s", (iso, out) => expect(formatDate(iso)).toBe(out));
});

describe("the display-format layer (plan §5)", () => {
  it.each([
    ["GRADE-3", "Grade 3"],
    ["KG-1", "KG 1"],
    ["PRE-KG", "Pre-KG"],
    ["GRADE-10", "Grade 10"],
    ["Nursery", "Nursery"],
  ])("formatGrade %s", (i, o) => expect(formatGrade(i)).toBe(o));

  it("formatClass", () => {
    expect(formatClass("GRADE-3", "A")).toBe("Grade 3 A");
    expect(formatClass("KG-1")).toBe("KG 1");
    expect(formatClass("KG-1", null)).toBe("KG 1");
    expect(formatClass("GRADE-3 · A · Morning")).toBe("Grade 3 A · Morning"); // a division name may hold " · "
    expect(formatClass("GRADE-4 \u00b7 B")).toBe("Grade 4 B");
  });

  it("formatYear", () => {
    expect(formatYear("2027-2028")).toBe("2027\u20132028");
    expect(formatYear("2027-2028", { ay: true })).toBe("AY 2027\u20132028");
  });

  it("formatAdmissionType", () => {
    expect(formatAdmissionType("new")).toBe("New admission");
    expect(formatAdmissionType("re_registration")).toBe("Re-registration");
    expect(formatAdmissionType("new", { short: true })).toBe("New");
    expect(formatAdmissionType("re_registration", { short: true })).toBe("Re-registration");
    expect(formatAdmissionType("other")).toBe("other");
  });

  it("formatSeats and isFull", () => {
    expect(formatSeats(2, 25)).toBe("2 of 25");
    expect(formatSeats(25, 25)).toBe("25 of 25");
    expect(formatSeats(26, 25)).toBe("26 of 25");
    expect(isFull(25, 25)).toBe(true);
    expect(isFull(26, 25)).toBe(true);
    expect(isFull(2, 25)).toBe(false);
  });

  it.each([
    [2700, "AED 2,700"],
    [0, "AED 0"],
    [-500, "\u2212AED 500"],
    [1234567, "AED 1,234,567"],
  ])("formatMoney %i", (n, o) => expect(formatMoney(n)).toBe(o));

  it("formatPhone", () => {
    expect(formatPhone("+971500000000")).toBe("+971 50 000 0000");
    expect(formatPhone("+97125551234")).toBe("+971 2 555 1234");
    expect(formatPhone("+447700900123")).toBe("+447700900123");
  });

  it("formatTrn", () => {
    expect(formatTrn("100000000000003")).toBe("100 0000 0000 0003");
    expect(formatTrn("12345")).toBe("12345");
  });

  it("formatIban", () => {
    expect(formatIban("AE070331234567890123456")).toBe("AE07 0331 2345 6789 0123 456");
    expect(formatIban("AE07 0331 2345 6789 0123 456")).toBe("AE07 0331 2345 6789 0123 456");
  });

  it("formatDiscount, the text the three inline builders gave", () => {
    expect(formatDiscount(10, 100)).toBe("10% + AED 100");
    expect(formatDiscount(10, 0)).toBe("10%");
    expect(formatDiscount(0, 100)).toBe("AED 100");
    expect(formatDiscount(0, 0)).toBe(EMPTY);
  });

  it("EMPTY is an en dash; formatDateTime shows UAE time", () => {
    expect(EMPTY).toBe("\u2013");
    expect(formatDateTime(new Date("2026-11-14T09:05:00Z"))).toBe("14 Nov 2026, 13:05");
  });
});

describe("oldestNote", () => {
  it("says today, 1 day, n days", () => {
    expect(oldestNote(0)).toBe("Oldest today");
    expect(oldestNote(1)).toBe("Oldest 1 day");
    expect(oldestNote(4)).toBe("Oldest 4 days");
  });
});

describe("paid at the counter (P12)", () => {
  const paid = new Date("2027-10-27T19:00:00+04:00");
  it("says the time alone on the day of the online payment, and the day before it on another", () => {
    expect(paidAtCounter(new Date("2027-10-27T18:40:00+04:00"), paid)).toBe("Already paid at the counter at 18:40");
    // past midnight in Dubai, still the same day in UTC
    expect(paidAtCounter(new Date("2027-10-28T00:10:00+04:00"), paid)).toBe(
      `Already paid at the counter on ${formatDate("2027-10-28")} at 00:10`,
    );
  });
});

describe("initials", () => {
  it.each([
    ["Aisha Noor Khan", "AN"],
    [" zayed  khan ", "ZK"],
    ["Bilal", "B"],
    ["12", "12"], // a class's roll number
    ["", ""],
  ])("%s", (name, want) => expect(initials(name)).toBe(want));
});
