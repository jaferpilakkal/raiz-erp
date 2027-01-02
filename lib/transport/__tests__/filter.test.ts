import { describe, expect, it } from "vitest";
import type { TransportStudent } from "@/lib/db/transport/students";
import { filtered, known } from "../filter";

const row = (
  id: string,
  gradeId: string,
  divisionId: string | null,
  areaId: string,
  busId?: string,
  routeId?: string,
) => ({ id, gradeId, divisionId, areaId, place: busId ? { busId, routeId } : null }) as unknown as TransportStudent;
const rows = [row("a", "g1", "d1", "x", "b1", "r1"), row("b", "g1", "d2", "y", "b1", "r2"), row("c", "g2", "d3", "x")];
const ids = (f: Parameters<typeof filtered>[1]) => filtered(rows, f).map((r) => r.id);

describe("Transportation's filters", () => {
  it("narrow together", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ busId: "b1" })).toEqual(["a", "b"]);
    expect(ids({ gradeId: "g1", areaId: "x" })).toEqual(["a"]);
    expect(ids({ divisionId: "d2", routeId: "r1" })).toEqual([]);
    expect(ids({ unassigned: true })).toEqual(["c"]);
  });
  it("a value no child has, or a division of another grade, narrows nothing", () => {
    expect(known(rows, { areaId: "gone", busId: "b1" })).toEqual({ busId: "b1" });
    expect(known(rows, { gradeId: "g2", divisionId: "d1" })).toEqual({ gradeId: "g2" });
  });
});
