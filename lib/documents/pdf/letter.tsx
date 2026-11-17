// The admission letter as an A4 PDF (ADR-008, wireframe screen 7, the client's ADMISSION LETTER TEMPLATE).
// Text nodes only (standards §1.4); every value comes from the stored snapshot, images from private Storage.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { layoutRows, splitFees, type LetterRow, type LetterSnapshot } from "../letter";

export type LetterImages = { letterhead: Buffer | null; logo: Buffer | null; photo: Buffer | null };

const ink = "#1f1f24";
const mut = "#6b6b75";
const line = "#b8b8c0";
const s = StyleSheet.create({
  page: { padding: 34, fontFamily: "Helvetica", fontSize: 9, color: ink },
  letterhead: { width: "100%", maxHeight: 96, objectFit: "contain", marginBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  logo: { width: 44, height: 44, objectFit: "contain" },
  name: { fontFamily: "Helvetica-Bold", fontSize: 13 },
  address: { color: mut, fontSize: 8.5, marginTop: 2 },
  title: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 11.5, letterSpacing: 0.8, marginVertical: 8 },
  sec: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    letterSpacing: 1,
    textTransform: "uppercase",
    borderBottomWidth: 0.6,
    borderBottomColor: line,
    paddingBottom: 2,
    marginTop: 9,
    marginBottom: 3,
  },
  row: { flexDirection: "row", paddingVertical: 2.2, gap: 6 },
  k: { width: 112, color: mut, fontSize: 8.5 },
  k2: { width: 98, color: mut, fontSize: 8.5 },
  v: { flex: 1, borderBottomWidth: 0.5, borderBottomColor: line, borderBottomStyle: "dotted", minHeight: 11 },
  admission: { flexDirection: "row", gap: 12 },
  photo: { width: 78, height: 96, objectFit: "cover", borderWidth: 0.6, borderColor: line },
  photoBox: {
    width: 78,
    height: 96,
    borderWidth: 0.6,
    borderColor: line,
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
  },
  fees: { flexDirection: "row", gap: 6 },
  bold: { fontFamily: "Helvetica-Bold" },
  sign: { flexDirection: "row", gap: 40, marginTop: 34 },
  signLine: { flex: 1, borderTopWidth: 0.8, borderTopColor: ink, paddingTop: 4, color: mut, fontSize: 8.5 },
});

const Field = ({ r, k = s.k, strong = false }: { r: LetterRow; k?: typeof s.k; strong?: boolean }) => (
  <>
    <Text style={strong ? [k, s.bold, { color: ink }] : k}>{r.label}</Text>
    <Text style={strong ? [s.v, s.bold] : s.v}>{r.value}</Text>
  </>
);

function Rows({ rows }: { rows: LetterRow[] }) {
  return (
    <>
      {layoutRows(rows).map((pair, i) => (
        <View key={i} style={s.row} wrap={false}>
          <Field r={pair[0]} />
          {pair[1] ? <Field r={pair[1]} k={s.k2} /> : !pair[0].wide && <View style={{ width: 98 + 6, flex: 1 }} />}
        </View>
      ))}
    </>
  );
}

export function LetterDocument({ snap, images }: { snap: LetterSnapshot; images: LetterImages }) {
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
                <Field r={r} />
              </View>
            ))}
          </View>
          {images.photo ? (
            <Image src={images.photo} style={s.photo} />
          ) : (
            <View style={s.photoBox}>
              <Text style={{ color: mut, fontSize: 8 }}>Photo of student</Text>
            </View>
          )}
        </View>

        {rest.map((sec) => (
          <View key={sec.title}>
            <Text style={s.sec}>{sec.title}</Text>
            <Rows rows={sec.rows} />
          </View>
        ))}

        <View wrap={false}>
          <Text style={s.sec}>Fee particulars</Text>
          {Array.from({ length: Math.max(fees.left.length, fees.right.length) }, (_, i) => (
            <View key={i} style={s.row}>
              {fees.left[i] ? <Field r={fees.left[i]} /> : <View style={{ width: 112 + 6, flex: 1 }} />}
              {fees.right[i] && <Field r={fees.right[i]} k={s.k2} strong={fees.right[i].label === "Total fee"} />}
            </View>
          ))}
          {fees.discounts.map((d) => (
            <View key={d.label} style={s.row}>
              <Field r={d} />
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

export const renderLetterPdf = (snap: LetterSnapshot, images: LetterImages) =>
  renderToBuffer(<LetterDocument snap={snap} images={images} />);
