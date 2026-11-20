// The admission letter as an A4 PDF (ADR-008, wireframe screen 7, the client's ADMISSION LETTER TEMPLATE).
// Text nodes only (standards §1.4); every value comes from the stored snapshot, images from private Storage.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { layoutRows, splitFees, type LetterRow, type LetterSnapshot } from "../letter";
import { BRAND, POPPINS, POPPINS_BOLD } from "./brand";

export type LetterImages = { letterhead: Buffer | null; logo: Buffer | null; photo: Buffer | null };

/** What differs between the templates: letter-1 is the first, grey Helvetica one; letter-2 is the Raiz brand. */
type Theme = {
  regular: { fontFamily: string; fontWeight?: number };
  bold: { fontFamily: string; fontWeight?: number };
  ink: string;
  mut: string;
  line: string;
  accent: string; // the title and the total
  heading: string; // section titles
  rule: string; // the line under a section title
  ruleWidth: number;
  size: number; // values
  labelSize: number;
  lineHeight?: number; // Poppins' own line is tall: letter-2 sets it, so the letter stays one page
  label: number; // the label column's width
  rowPad: number;
  signGap: number;
};
const THEMES: Record<string, Theme> = {
  "letter-1": {
    regular: { fontFamily: "Helvetica" },
    bold: { fontFamily: "Helvetica-Bold" },
    ink: "#1f1f24",
    mut: "#6b6b75",
    line: "#b8b8c0",
    accent: "#1f1f24",
    heading: "#1f1f24",
    rule: "#b8b8c0",
    ruleWidth: 0.6,
    size: 9,
    labelSize: 8.5,
    label: 112,
    rowPad: 2.2,
    signGap: 34,
  },
  "letter-2": {
    regular: POPPINS,
    bold: POPPINS_BOLD,
    ink: BRAND.ink,
    mut: BRAND.muted,
    line: BRAND.line,
    accent: BRAND.purple,
    heading: BRAND.deep,
    rule: BRAND.green,
    ruleWidth: 1,
    size: 8.5,
    labelSize: 8,
    lineHeight: 1.3,
    label: 128,
    rowPad: 1.5,
    signGap: 24,
  },
};
export const LETTER_TEMPLATES = Object.keys(THEMES);

const styles = (t: Theme) =>
  StyleSheet.create({
    page: {
      padding: 34,
      ...t.regular,
      fontSize: t.size,
      color: t.ink,
      ...(t.lineHeight && { lineHeight: t.lineHeight }),
    },
    letterhead: { width: "100%", maxHeight: 96, objectFit: "contain", marginBottom: 8 },
    head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
    logo: { width: 44, height: 44, objectFit: "contain" },
    name: { ...t.bold, fontSize: 13, color: t.heading },
    address: { color: t.mut, fontSize: 8.5, marginTop: t.lineHeight ? 4 : 2 },
    title: { textAlign: "center", ...t.bold, fontSize: 11.5, letterSpacing: 0.8, marginVertical: 8, color: t.accent },
    sec: {
      ...t.bold,
      fontSize: 8,
      letterSpacing: 1,
      textTransform: "uppercase",
      color: t.heading,
      borderBottomWidth: t.ruleWidth,
      borderBottomColor: t.rule,
      paddingBottom: 2,
      marginTop: 9,
      marginBottom: 3,
    },
    row: { flexDirection: "row", paddingVertical: t.rowPad, gap: 6 },
    k: { width: t.label, color: t.mut, fontSize: t.labelSize },
    k2: { width: t.label - 14, color: t.mut, fontSize: t.labelSize },
    v: { flex: 1, borderBottomWidth: 0.5, borderBottomColor: t.line, borderBottomStyle: "dotted", minHeight: 11 },
    admission: { flexDirection: "row", gap: 12 },
    photo: { width: 78, height: 96, objectFit: "cover", borderWidth: 0.6, borderColor: t.line },
    photoBox: {
      width: 78,
      height: 96,
      borderWidth: 0.6,
      borderColor: t.line,
      borderStyle: "dashed",
      justifyContent: "center",
      alignItems: "center",
    },
    fees: { flexDirection: "row", gap: 6 },
    bold: t.bold,
    total: { color: t.accent },
    sign: { flexDirection: "row", gap: 40, marginTop: t.signGap },
    signLine: {
      flex: 1,
      borderTopWidth: 0.8,
      borderTopColor: t.ink,
      paddingTop: 4,
      color: t.mut,
      fontSize: t.labelSize,
    },
    photoNote: { color: t.mut, fontSize: 8 },
  });
type Styles = ReturnType<typeof styles>;
const SHEETS = Object.fromEntries(Object.entries(THEMES).map(([k, t]) => [k, styles(t)]));

const Field = ({ s, r, k = s.k, strong = false }: { s: Styles; r: LetterRow; k?: Styles["k"]; strong?: boolean }) => (
  <>
    <Text style={strong ? [k, s.bold, s.total] : k}>{r.label}</Text>
    <Text style={strong ? [s.v, s.bold, s.total] : s.v}>{r.value}</Text>
  </>
);

function Rows({ s, rows }: { s: Styles; rows: LetterRow[] }) {
  return (
    <>
      {layoutRows(rows).map((pair, i) => (
        <View key={i} style={s.row} wrap={false}>
          <Field s={s} r={pair[0]} />
          {pair[1] ? (
            <Field s={s} r={pair[1]} k={s.k2} />
          ) : (
            !pair[0].wide && <View style={{ width: (s.k2.width as number) + 6, flex: 1 }} />
          )}
        </View>
      ))}
    </>
  );
}

/** The letter in the layout of `template` (a version keeps the template it was made with, ADR-008). */
export function LetterDocument({
  snap,
  images,
  template,
}: {
  snap: LetterSnapshot;
  images: LetterImages;
  template: string;
}) {
  const s = SHEETS[template];
  const [admission, ...rest] = snap.sections;
  const fees = splitFees(snap.fees);
  return (
    <Document title={snap.title} author={snap.institution.name}>
      <Page size="A4" style={s.page}>
        {images.letterhead ? (
          <Image src={images.letterhead} style={s.letterhead} />
        ) : (
          <View style={s.head}>
            {images.logo && <Image src={images.logo} style={s.logo} />}
            <View>
              <Text style={s.name}>{snap.institution.name}</Text>
              {snap.institution.address ? <Text style={s.address}>{snap.institution.address}</Text> : null}
            </View>
          </View>
        )}
        <Text style={s.title}>{snap.title}</Text>

        <Text style={s.sec}>{admission.title}</Text>
        <View style={s.admission}>
          <View style={{ flex: 1 }}>
            {admission.rows.map((r) => (
              <View key={r.label} style={s.row}>
                <Field s={s} r={r} />
              </View>
            ))}
          </View>
          {images.photo ? (
            <Image src={images.photo} style={s.photo} />
          ) : (
            <View style={s.photoBox}>
              <Text style={s.photoNote}>Photo of student</Text>
            </View>
          )}
        </View>

        {rest.map((sec) => (
          <View key={sec.title}>
            <Text style={s.sec}>{sec.title}</Text>
            <Rows s={s} rows={sec.rows} />
          </View>
        ))}

        <View wrap={false}>
          <Text style={s.sec}>Fee particulars</Text>
          {Array.from({ length: Math.max(fees.left.length, fees.right.length) }, (_, i) => (
            <View key={i} style={s.row}>
              {fees.left[i] ? (
                <Field s={s} r={fees.left[i]} />
              ) : (
                <View style={{ width: (s.k.width as number) + 6, flex: 1 }} />
              )}
              {fees.right[i] && <Field s={s} r={fees.right[i]} k={s.k2} strong={fees.right[i].label === "Total fee"} />}
            </View>
          ))}
          {fees.discounts.map((d) => (
            <View key={d.label} style={s.row}>
              <Field s={s} r={d} />
            </View>
          ))}
        </View>

        <View style={s.sign} wrap={false}>
          <Text style={s.signLine}>Signature (parent)</Text>
          <Text style={s.signLine}>Signature (admission office)</Text>
        </View>
      </Page>
    </Document>
  );
}

export function renderLetterPdf(snap: LetterSnapshot, images: LetterImages, template: string) {
  if (!SHEETS[template]) throw new Error(`No renderer for template ${template}`);
  return renderToBuffer(<LetterDocument snap={snap} images={images} template={template} />);
}
