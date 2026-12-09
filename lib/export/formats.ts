// The export formats by name: constants only, so the Export menu (a client component) can import them.
export const FORMATS = ["csv", "xlsx", "pdf"] as const;
export type ExportFormat = (typeof FORMATS)[number];
/** The route's `format` parameter; anything else (or none) is the CSV, as before the other two existed. */
export const parseFormat = (v: unknown): ExportFormat =>
  FORMATS.includes(v as ExportFormat) ? (v as ExportFormat) : "csv";
export const FORMAT_LABEL: Record<ExportFormat, string> = { csv: "CSV", xlsx: "Excel", pdf: "PDF" };
