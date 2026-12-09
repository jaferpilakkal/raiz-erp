// A list as an A4 landscape PDF (ADR-041): the title, the filters in words with the row count, the table with its
// headings on every page, and page numbers. Text nodes only (standards §1.4); the brand's fonts and colours.
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { BRAND, FIGURES, POPPINS, POPPINS_BOLD, SIZE } from "@/lib/documents/pdf/brand";
import { formatAed, formatClass, formatDate } from "@/lib/format";
import { headerOf, type Cell, type ListColumn, type ListExport } from ".";

const MARGIN = 36;
const GAP = 8; // between two columns
const WIDTH = 842 - 2 * MARGIN; // A4 landscape, in points

const s = StyleSheet.create({
  page: { paddingTop: 32, paddingHorizontal: MARGIN, paddingBottom: 44, ...POPPINS, color: BRAND.ink },
  title: { ...POPPINS_BOLD, fontSize: SIZE.title, color: BRAND.purple },
  filters: { fontSize: SIZE.data, color: BRAND.muted, marginTop: 2, marginBottom: 10 },
  head: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: BRAND.deep, paddingBottom: 3 },
  th: { ...POPPINS_BOLD, color: BRAND.muted, paddingRight: GAP },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: BRAND.hair, paddingVertical: 4 },
  td: { paddingRight: GAP },
  empty: { fontSize: SIZE.data, color: BRAND.muted, marginTop: 12 },
  foot: { position: "absolute", bottom: 20, right: MARGIN, fontSize: SIZE.label, color: BRAND.muted },
});

/**
 * A cell as paper shows it (the files keep the stored value, for sorting and sums): whole dirhams with their commas,
 * a date as "15 Nov 2027", a class as "Grade 7 A".
 */
export function printed(v: Cell): string {
  if (v === null) return "";
  if (typeof v === "number") return formatAed(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return /^(GRADE-\d+|KG-\d+|PRE-KG)( · .+)?$/.test(v) ? formatClass(v.replace(/ · none$/, "")) : v;
}

// Poppins is not monospaced. A text's width in ems, near enough to lay a table out: capitals run wide, spaces and
// points narrow. On the generous side, so a word never runs into the next column.
const ems = (text: string) =>
  [...text].reduce(
    (w, c) => w + (/[A-Z]/.test(c) ? 0.74 : /[0-9+]/.test(c) ? 0.66 : /[ .,·'-]/.test(c) ? 0.34 : 0.6),
    0,
  );
/** Text breaks only at spaces, so a column is never narrower than its longest word. */
const longestWord = (text: string) => Math.max(...text.split(" ").map(ems));
const FIGURE = /^-?[\d,]+(\.\d\d)?$/;

/**
 * Each column's width in points and the type size that makes the table fit the page: every column gets its longest
 * word, the room left is shared by how much more each would need to stay on one line (a long note wraps), and a list
 * with too many columns for the page is set smaller rather than cut.
 */
export function layout(columns: ListColumn[], text: string[][]) {
  const cells = (i: number) => [headerOf(columns[i]!), ...text.map((r) => r[i]!)];
  const least = columns.map((_, i) => Math.max(...cells(i).map(longestWord)));
  const full = columns.map((c, i) =>
    Math.min(Math.max(typeof c === "string" ? 0 : c.width * 0.6, ...cells(i).map(ems)), 18),
  );
  const need = (size: number) => least.reduce((sum, w) => sum + w * size + GAP, 0);
  const size = Math.min(
    SIZE.data,
    (SIZE.data * (WIDTH - columns.length * GAP)) / (need(SIZE.data) - columns.length * GAP),
  );
  const spare = Math.max(WIDTH - need(size), 0);
  const wanted = full.map((w, i) => Math.max(w - least[i]!, 0));
  const all = wanted.reduce((a, b) => a + b, 0);
  return {
    size,
    widths: least.map((w, i) => w * size + GAP + (all ? Math.min((spare * wanted[i]!) / all, wanted[i]! * size) : 0)),
  };
}

export function ListDocument({ title, filters, columns, rows }: ListExport) {
  const text = rows.map((r) => columns.map((_, i) => printed(r[i] ?? null)));
  const { size, widths } = layout(columns, text);
  // a column of amounts (whole dirhams, or a VAT split's two decimals) lines up on the right
  const figures = columns.map(
    (_, i) => rows.some((r) => typeof r[i] === "number") && text.every((r) => r[i] === "" || FIGURE.test(r[i]!)),
  );
  const cell = (i: number) => ({ width: widths[i]!, textAlign: figures[i] ? ("right" as const) : ("left" as const) });
  return (
    <Document title={title}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.filters}>
          {[...filters, `${rows.length} ${rows.length === 1 ? "row" : "rows"}`].join(" · ")}
        </Text>
        <View style={[s.head, { fontSize: size - 1 }]} fixed>
          {columns.map((c, i) => (
            <Text key={i} style={[s.th, cell(i)]}>
              {headerOf(c)}
            </Text>
          ))}
        </View>
        {text.map((r, n) => (
          <View key={n} style={[s.row, { fontSize: size }]} wrap={false}>
            {r.map((v, i) => (
              <Text key={i} style={[s.td, cell(i), figures[i] ? FIGURES : {}]}>
                {v}
              </Text>
            ))}
          </View>
        ))}
        {!rows.length && <Text style={s.empty}>Nothing matches these filters.</Text>}
        <Text style={s.foot} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );
}

export const listPdf = (title: string, filters: string[], columns: ListColumn[], rows: Cell[][]) =>
  renderToBuffer(<ListDocument title={title} filters={filters} columns={columns} rows={rows} />);
