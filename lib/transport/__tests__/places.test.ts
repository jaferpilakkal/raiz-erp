import { describe, expect, it } from "vitest";
import {
  listDay,
  numberDay,
  renumbered,
  ridesOn,
  seatedOn,
  seatsTaken,
  sortedByNumbers,
  startDay,
  type Place,
  type RideYear,
} from "@/lib/transport/places";

// Stage 3 task 3.1 (decision 5; gaps 3 and 4).
/** April to March, billed April to June, September to December and January to March: bit 0 is April. */
const april: RideYear = {
  startDate: "2027-04-01",
  endDate: "2028-03-31",
  termMonths: [0b111, 0b1111 << 5, 0b111 << 9],
};
/** September to June, billed all ten months: bit 0 is September. */
const september: RideYear = {
  startDate: "2027-09-01",
  endDate: "2028-06-30",
  termMonths: [0b1111, 0b111 << 4, 0b111 << 7],
};
const ALL = 0b111 | (0b1111 << 5) | (0b111 << 9);

const place = (id: string, position: number, over: Partial<Place> = {}): Place => ({
  id,
  enrolmentId: `e-${id}`,
  institutionId: "a",
  position,
  firstDay: "2027-04-01",
  lastDay: "2028-03-31",
  ...over,
});
const ids = (places: readonly Place[]) => places.map((p) => p.id);

describe("listDay (gap 4)", () => {
  it("is the year's first day before it begins, and today in a billed month", () => {
    expect(listDay(april, "2027-02-10")).toBe("2027-04-01");
    expect(listDay(april, "2027-05-10")).toBe("2027-05-10");
    expect(listDay(april, "2028-03-31")).toBe("2028-03-31");
  });
  it("is the next billed month's first day in July and August", () => {
    expect(listDay(april, "2027-07-10")).toBe("2027-09-01");
    expect(listDay(april, "2027-08-31")).toBe("2027-09-01");
  });
  it("stays today after the last billed month, and the year's last day after the year", () => {
    const short: RideYear = { ...april, termMonths: [0b111, 0b1111 << 5, 0b1 << 9] }; // billed to January
    expect(listDay(short, "2028-02-10")).toBe("2028-02-10");
    expect(listDay(april, "2028-05-01")).toBe("2028-03-31");
  });
});

describe("startDay", () => {
  it("is today inside a billed year, and never before the year", () => {
    expect(startDay(april, ALL, "2027-05-10")).toBe("2027-05-10");
    expect(startDay(april, ALL, "2027-02-10")).toBe("2027-04-01");
  });
  it("is not before the first month the bus is billed", () => {
    expect(startDay(april, ALL & ~0b111, "2027-05-10")).toBe("2027-09-01");
    expect(startDay(april, 0b1 << 1, "2027-02-10")).toBe("2027-05-01");
  });
});

describe("seats and riding", () => {
  const all = [place("late", 2, { firstDay: "2027-06-01" }), place("b", 3), place("a", 1)];
  it("lists those seated on a day in pick-up order; one who starts next month is not yet on it", () => {
    expect(ids(seatedOn(all, "2027-05-31"))).toEqual(["a", "b"]);
    expect(ids(seatedOn(all, "2027-06-01"))).toEqual(["a", "late", "b"]);
  });
  it("keeps the seat and number of a child who skips a month, who does not ride in it", () => {
    const skips = ALL & ~(0b1 << 1); // May
    expect(ids(seatedOn(all, "2027-05-10"))).toContain("a");
    expect(ridesOn(april, skips, "2027-05-10")).toBe(false);
    expect(ridesOn(april, skips, "2027-06-10")).toBe(true);
    expect(ridesOn(april, ALL, "2027-07-10")).toBe(false); // not billed, so no bus
  });
  it("reads each institution on its own day, with years that differ", () => {
    const places = [
      place("a", 1),
      place("b", 2, { institutionId: "b", firstDay: "2027-09-01", lastDay: "2028-06-30" }),
    ];
    const days: Record<string, string> = { a: listDay(april, "2027-05-10"), b: listDay(september, "2027-05-10") };
    expect(days).toEqual({ a: "2027-05-10", b: "2027-09-01" });
    expect(ids(seatedOn(places, (p) => days[p.institutionId]!))).toEqual(["a", "b"]);
    expect(ids(seatedOn(places, "2027-05-10"))).toEqual(["a"]);
  });
  it("counts the most seats taken on any one day: a seat left in November is free for December", () => {
    const places = [place("leaves", 1, { lastDay: "2027-11-30" }), place("starts", 2, { firstDay: "2027-12-01" })];
    expect(seatsTaken(places, "2027-11-01", "2028-03-31")).toBe(1);
    const overlap = [places[0]!, place("starts", 2, { firstDay: "2027-11-30" })];
    expect(seatsTaken(overlap, "2027-11-01", "2028-03-31")).toBe(2);
    expect(seatsTaken([], "2027-11-01", "2028-03-31")).toBe(0);
  });
  it("does not count next year's places today", () => {
    const places = [place("now", 1), place("next", 2, { firstDay: "2028-04-01", lastDay: "2029-03-31" })];
    expect(seatsTaken(places, "2027-05-10", "2028-03-31")).toBe(1);
  });
});

describe("the order", () => {
  it("reads a place's number on the list's day, or on its own first or last day", () => {
    const p = { firstDay: "2027-06-01", lastDay: "2027-11-30" };
    expect(numberDay(p, "2027-05-10")).toBe("2027-06-01");
    expect(numberDay(p, "2027-07-10")).toBe("2027-07-10");
    expect(numberDay(p, "2027-12-10")).toBe("2027-11-30");
  });
  // w starts later: it is not seated on the day, and keeps its own place in the order
  const trip = [place("a", 1), place("w", 2, { firstDay: "2027-09-01" }), place("b", 3), place("c", 4)];
  const day = "2027-05-10";
  const seatedAfter = (id: string, n: number) => ids(seatedOn(renumbered(trip, id, n, day).map((p, i) => ({ ...p, position: i + 1 })), day)); // prettier-ignore

  it("moves a child first, to the middle and last among those seated that day", () => {
    expect(seatedAfter("c", 1)).toEqual(["c", "a", "b"]);
    expect(seatedAfter("a", 2)).toEqual(["b", "a", "c"]);
    expect(seatedAfter("a", 3)).toEqual(["b", "c", "a"]);
    expect(seatedAfter("c", 2)).toEqual(["a", "c", "b"]);
  });
  it("keeps every place, those not seated that day in their order", () => {
    expect(ids(renumbered(trip, "c", 1, day))).toEqual(["c", "a", "w", "b"]);
    expect(ids(renumbered(trip, "a", 3, day))).toEqual(["w", "b", "c", "a"]);
    expect(ids(renumbered(trip, "nobody", 1, day))).toEqual(["a", "w", "b", "c"]);
  });
});

it("renumbered takes a child's place still to come along", () => {
  const later = place("z", 1, { enrolmentId: "e-a", firstDay: "2027-11-01" });
  const trip = [place("a", 1), later, place("b", 2), place("c", 3)];
  expect(ids(renumbered(trip, "a", 3, "2027-05-10"))).toEqual(["b", "c", "a", "z"]);
});

describe("sortedByNumbers (task 5.1)", () => {
  const trip = [place("a", 1), place("b", 2), place("c", 3), place("d", 4)];
  const sorted = (typed: Record<string, number>, over = trip) =>
    ids(sortedByNumbers(over, new Map(Object.entries(typed)), new Map(over.map((p) => [p.id, p.position]))));

  it("sorts by the typed numbers, gaps and all", () => {
    expect(sorted({ a: 3, b: 2, c: 1, d: 90 })).toEqual(["c", "b", "a", "d"]);
    expect(sorted({ a: 1, b: 2, c: 3, d: 4 })).toEqual(["a", "b", "c", "d"]);
  });

  it("gives a child the number typed, though another still has it", () => {
    expect(sorted({ a: 1, b: 2, c: 1, d: 4 })).toEqual(["c", "a", "b", "d"]); // up: before the one who had it
    expect(sorted({ a: 3, b: 2, c: 3, d: 4 })).toEqual(["b", "c", "a", "d"]); // down: after
  });

  it.each([
    [{ d: 1, e: 2 }, "deabc"],
    [{ e: 1, d: 2 }, "edabc"],
    [{ a: 3, d: 1 }, "dbace"],
    [{ a: 4, b: 5 }, "cdeab"],
    [{ a: 5, b: 5, c: 4 }, "decab"], // two for the last number: both at the end, in the order they had
  ])("gives each of several moved at once the number typed: %o", (typed, order) => {
    const five = [...trip, place("e", 5)];
    expect(sorted({ a: 1, b: 2, c: 3, d: 4, e: 5, ...typed }, five).join("")).toBe(order);
  });

  it("gives the next number when one who is not shown has it", () => {
    expect(sorted({ a: 1, c: 3, d: 2 })).toEqual(["a", "b", "d", "c"]);
  });

  it("leaves one who is not shown where they are", () => {
    expect(sorted({ a: 4, c: 3, d: 1 })).toEqual(["d", "b", "c", "a"]);
  });

  it("takes a child's place still to come along with the one shown", () => {
    const later = place("z", 2, { enrolmentId: "e-a", firstDay: "2027-11-01" });
    expect(sorted({ a: 3, b: 1, c: 2 }, [trip[0]!, later, trip[1]!, trip[2]!])).toEqual(["b", "c", "a", "z"]);
  });
});
