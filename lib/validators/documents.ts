import { z } from "zod";

/** The form's four documents (owner, 7 Dec 2026, ADR-038), in its order; the column of each is `<key>DocPath`. */
export const DOCUMENTS = [
  { key: "emiratesId", label: "Emirates ID" },
  { key: "sponsorEmiratesId", label: "Sponsor's Emirates ID" },
  { key: "passport", label: "Passport" },
  { key: "other", label: "Other" },
] as const;
export type DocumentKey = (typeof DOCUMENTS)[number]["key"];
export const docColumn = <K extends DocumentKey>(k: K) => `${k}DocPath` as const;
export const MAX_PARTS = 2;
export const MAX_PART_BYTES = 2 * 1024 * 1024;

/** A staged part's token, as `stagePart` named it in the `uploads` bucket: a random UUID and the part's kind. */
export const PART_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|pdf)$/;

/** One hidden `doc.<key>` box: the staged parts' tokens, space-separated, in the order they were chosen. */
export const partTokens = z.preprocess(
  (v) => (typeof v === "string" ? v.split(" ").filter(Boolean) : (v ?? [])),
  z
    .array(z.string().regex(PART_TOKEN, "Choose the file again"))
    .max(MAX_PARTS, `${MAX_PARTS} files at most for one document`),
);

/** The form's documents: the staged parts of each. */
export const documentParts = z
  .object({ emiratesId: partTokens, sponsorEmiratesId: partTokens, passport: partTokens, other: partTokens })
  .default({ emiratesId: [], sponsorEmiratesId: [], passport: [], other: [] });
export type DocumentParts = z.output<typeof documentParts>;

/** A staff Documents save (screens 5 and 12): at least one document's files; a document left empty keeps its file. */
export const documentsSave = documentParts.refine(
  (d) => Object.values(d).some((p) => p.length > 0),
  "Choose a file for at least one document.",
);
