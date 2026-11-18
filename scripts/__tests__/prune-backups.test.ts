import { describe, expect, it } from "vitest";
import { backupsToDelete } from "../ops/prune-backups";

// Daily names from `from` going back `n` days (UTC dates; the names carry the Abu Dhabi date of the run).
const days = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    return `raiz-${d.toISOString().slice(0, 10)}.tar.gpg`;
  });

describe("backupsToDelete", () => {
  it("keeps everything while there are 14 copies or fewer", () => {
    expect(backupsToDelete(days("2027-03-10", 14))).toEqual([]);
  });

  it("keeps the 14 newest days and the 8 newest Sundays of 120 days", () => {
    const all = days("2027-03-10", 120); // 10 Mar 2027 is a Wednesday
    const kept = all.filter((n) => !backupsToDelete(all).includes(n));
    const sundays = kept.filter((n) => new Date(`${n.slice(5, 15)}T00:00:00Z`).getUTCDay() === 0);
    expect(kept.slice(0, 14)).toEqual(all.slice(0, 14));
    expect(sundays).toHaveLength(8);
    // the two Sundays among the 14 newest days count towards the 8, so 14 + 6 copies remain
    expect(kept).toHaveLength(20);
    expect(kept.at(-1)).toBe("raiz-2027-01-17.tar.gpg");
  });

  it("decides from the copies that exist, not from today: a long gap deletes nothing new", () => {
    expect(backupsToDelete(days("2026-01-01", 14))).toEqual([]);
  });

  it("leaves other names alone and is order-free", () => {
    const all = [...days("2027-03-10", 30), "notes.txt", "raiz-latest.tar.gpg"].reverse();
    const del = backupsToDelete(all);
    expect(del).not.toContain("notes.txt");
    expect(del).not.toContain("raiz-latest.tar.gpg");
    expect(del).toHaveLength(30 - 14 - 2); // two older Sundays kept
  });
});
