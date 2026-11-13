// `pnpm fees:demo`: the wireframe's fictional Aisha example, printed as the admission letter's fee particulars.
import { computeFeePlan } from "../lib/fees";
import { aisha } from "../tests/factories";

for (const { label, value } of computeFeePlan(aisha).letter) console.log(`${label.padEnd(28)} ${value}`);
