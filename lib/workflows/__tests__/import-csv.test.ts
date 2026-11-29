import { describe, expect, it } from "vitest";
import { parseImportCsv } from "@/lib/workflows/collection/import-csv";

const HEAD = "admission_no,receipt_no,received_on,amount,mode,reference,note";

describe("parseImportCsv (the go-live carry-over file)", () => {
  it("reads a row, trimming cells and lowercasing the mode", () => {
    expect(parseImportCsv(`${HEAD}\n RZ-1 , R-1 ,2027-04-15, 3317 ,POS,TXN 9,\n`)).toEqual([
      {
        line: 2,
        admissionNo: "RZ-1",
        receiptNo: "R-1",
        receivedOn: "2027-04-15",
        amount: "3317",
        mode: "pos",
        reference: "TXN 9",
        note: "",
      },
    ]);
  });
  it("drops the byte order mark Excel puts first, and reads CRLF lines", () => {
    const rows = parseImportCsv(`﻿${HEAD}\r\nRZ-1,R-1,2027-04-15,100,cash,,\r\nRZ-2,R-2,2027-04-16,200,cash,,\r\n`);
    expect(rows.map((r) => [r.line, r.admissionNo])).toEqual([
      [2, "RZ-1"],
      [3, "RZ-2"],
    ]);
  });
  it("skips blank lines but keeps the true line numbers", () => {
    const rows = parseImportCsv(`${HEAD}\n\nRZ-1,R-1,2027-04-15,100,cash,,\n,,,,,,\n\nRZ-2,R-2,2027-04-16,200,cash,,`);
    expect(rows.map((r) => [r.line, r.admissionNo])).toEqual([
      [3, "RZ-1"],
      [6, "RZ-2"],
    ]);
  });
  it("reads quoted cells with commas, doubled quotes and line breaks", () => {
    const [r, next] = parseImportCsv(
      `${HEAD}\nRZ-1,R-1,2027-04-15,100,other,"TRF, bank","Said ""paid"" by\nfather"\nRZ-2,R-2,2027-04-16,200,cash,,\n`,
    );
    expect(r).toMatchObject({ reference: "TRF, bank", note: 'Said "paid" by\nfather' });
    expect(next).toMatchObject({ line: 4, admissionNo: "RZ-2" });
  });
  it("uppercases the admission number, as the database stores it", () => {
    expect(parseImportCsv(`${HEAD}\nrz-1001,R-1,2027-04-15,100,cash,,`)[0]!.admissionNo).toBe("RZ-1001");
  });
  it("accepts a header in capitals and a file with only a header", () => {
    expect(parseImportCsv(HEAD.toUpperCase())).toEqual([]);
  });
  it("refuses a wrong header, a short row and an unclosed quote, in plain words", () => {
    expect(() => parseImportCsv("a,b\n1,2")).toThrow(/first line must be exactly/);
    expect(() => parseImportCsv(`${HEAD}\nRZ-1,R-1,2027-04-15`)).toThrow(/Line 2 has 3 cells/);
    expect(() => parseImportCsv(`${HEAD}\nRZ-1,"R-1,2027`)).toThrow(/never closed/);
    // a quote mid-cell would swallow the rows after it, so the count check could not see them
    expect(() =>
      parseImportCsv(`${HEAD}\nRZ-1,R-1,2027-04-15,100,other,,Paid 2" cheque\nRZ-2,R-2,2027-04-16,200,other,,5" x\n`),
    ).toThrow(/Line 2 has a quote inside a cell/);
  });
});
