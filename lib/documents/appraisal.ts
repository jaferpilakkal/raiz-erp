// An appraisal's PDF (H10): the facts fixed at Finish inside the appraisal itself. The raise is never on it (§3.11).
import { formatDate } from "@/lib/format";
import { average, periodText, type Mark } from "@/lib/hr/appraisal";

export const APPRAISAL_TEMPLATE = "appraisal-v1";
export type AppraisalSnapshot = {
  template: string;
  institution: { name: string; logo: string | null };
  name: string;
  jobTitle: string;
  from: string;
  to: string;
  filledBy: string;
  finishedOn: string;
  marks: Mark[];
  wentWell: string;
  improve: string;
};

export const appraisalFacts = (s: AppraisalSnapshot) => ({
  facts: [
    ["Name", s.name],
    ["Job title", s.jobTitle],
    ["Filled in by", s.filledBy],
    ["Finished", formatDate(s.finishedOn)],
  ] as [string, string][],
  period: periodText(s.from, s.to),
  average: average(s.marks),
});

/** "Appraisal-Salma-Example-2026-09-2027-08.pdf" */
export const appraisalFileName = (s: AppraisalSnapshot) =>
  `${`Appraisal ${s.name} ${s.from} ${s.to}`.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
