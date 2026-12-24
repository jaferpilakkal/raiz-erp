import { expect, it } from "vitest";
import { whyNotPlaced } from "../next-year";

const next = { institutionId: "rlc", institutionName: "Raiz Learning Centre", areaId: "shamkha" };
const was = { institutionId: "rlc", areaId: "shamkha", uses: true, until: null, rode: true };

it("says why a child has no place next year (Y8), and nothing when it is the route's matter", () => {
  expect(whyNotPlaced(next, undefined)).toBe("New student");
  expect(whyNotPlaced(next, { ...was, institutionId: "rzg" })).toBe("New at Raiz Learning Centre");
  expect(whyNotPlaced(next, { ...was, uses: false, rode: false })).toBe("Had no bus this year");
  expect(whyNotPlaced(next, { ...was, rode: false })).toBe("Had no bus this year"); // wanted one, never placed
  expect(whyNotPlaced(next, { ...was, until: "2027-10-31", rode: false })).toBe("Stopped this year");
  expect(whyNotPlaced(next, { ...was, areaId: "baniyas" })).toBe("New area");
  expect(whyNotPlaced(next, was)).toBeNull();
});
