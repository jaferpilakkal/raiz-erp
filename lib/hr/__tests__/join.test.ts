import { expect, it } from "vitest";
import { proposed } from "@/lib/hr/join";

const records = [
  { id: "noor", name: "Noor Example", email: null },
  { id: "lina", name: "Lina Example", email: "Lina@example.com" },
  { id: "sara1", name: "Sara Example", email: null },
  { id: "sara2", name: "Sara Sample", email: null },
];

it.each([
  [{ name: "Somebody", email: "lina@example.com" }, "lina"], // the email wins over the name
  [{ name: "Ms Noor" }, "noor"],
  [{ name: " noor  example" }, "noor"],
  [{ name: "Sara" }, null], // two of them: whoever checks the list chooses
  [{ name: "Sara Sample" }, "sara2"],
  [{ name: "No" }, null], // not a whole word of hers
  [{ name: "Ms " }, null],
])("%o is %s", (who, id) => expect(proposed(who, records)).toBe(id));
