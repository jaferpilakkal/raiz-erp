// The admission letter as an A4 PDF (ADR-008, wireframe screen 7, the client's ADMISSION LETTER TEMPLATE), on the
// documents' frame (frame.tsx). Text nodes only (standards §1.4); every value comes from the stored snapshot, images
// from private Storage. One page, with or without a letterhead.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, Path, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { RIBBON } from "@/lib/ribbon";
import { layoutRows, splitFees, type LetterRow, type LetterSnapshot } from "../letter";
import { BRAND, watermarkPng } from "./brand";
import {
  A4,
  AMOUNT,
  f,
  Field,
  GUTTER,
  Head,
  HALF,
  LABEL,
  LABEL_RIGHT,
  Line,
  ROW,
  Sec,
  Signs,
  TitleRow,
  TRACK,
  WIDTH,
} from "./frame";

export type LetterImages = { letterhead: Buffer | null; logo: Buffer | null; photo: Buffer | null };

/**
 * letter-4 (10 Dec 2026) is letter-3 (the 1 Dec 2026 redesign) on the designer's letterhead page: the letterhead edge
 * to edge, the pale root mark behind the text, the ribbon at the foot. letter-1 to letter-3 were the earlier looks;
 * only test letters on production carry them, and they print in this layout.
 * shortcut: the older ids render as letter-4 until the go-live wipe (runbook B11) removes the last test letter; from
 * then on a layout change keeps the old renderer (ADR-008).
 */
export const LETTER_TEMPLATES = ["letter-1", "letter-2", "letter-3", "letter-4"];

const MARK = 300; // the root mark's width behind the text
const RIBBON_HEIGHT = 46; // its foot 5 mm above the paper's edge, inside an office printer's reach

const PHOTO = { width: 0.8 * 5 * ROW, height: 5 * ROW }; // 4:5, as tall as the five admission rows

/** A letterhead page's padding: what it prints ends above the ribbon. */
export const LETTERHEAD_PAGE = { paddingBottom: RIBBON_HEIGHT + 20 };

const s = StyleSheet.create({
  photo: { ...PHOTO, objectFit: "cover" },
  page: LETTERHEAD_PAGE,
  mark: { position: "absolute", width: MARK, height: MARK, left: (A4.width - MARK) / 2, top: 360, opacity: 0.07 },
  ribbon: {
    position: "absolute",
    left: 0,
    top: A4.height - RIBBON_HEIGHT - 14,
    width: A4.width,
    height: RIBBON_HEIGHT,
  },
  photoBox: {
    ...PHOTO,
    borderWidth: 0.6,
    borderColor: BRAND.line,
    justifyContent: "center",
    alignItems: "center",
  },
});

function Rows({ rows }: { rows: LetterRow[] }) {
  return (
    <>
      {layoutRows(rows).map(([a, b], i) => (
        <View key={i} style={[f.row, { gap: GUTTER }]} wrap={false}>
          <Field label={a.label} value={a.value} width={a.wide ? WIDTH : HALF} />
          {b && <Field label={b.label} value={b.value} width={HALF} labelWidth={LABEL_RIGHT} />}
        </View>
      ))}
    </>
  );
}

/** The fee section's heading carries the currency over each half's amounts, so the table needs no head row. */
const FeeHead = () => (
  <View style={[f.sec, { flexDirection: "row", gap: GUTTER }]} minPresenceAhead={80}>
    {["Fee particulars", ""].map((t, i) => (
      <View key={i} style={{ width: HALF, flexDirection: "row" }}>
        <Text style={{ flex: 1 }}>{t}</Text>
        {/* tracking also follows the last letter: pulled back so "AED" ends where the digits do */}
        <Text style={{ width: AMOUNT, textAlign: "right", marginRight: -TRACK }}>AED</Text>
      </View>
    ))}
  </View>
);

/** The letterhead page's own marks, behind everything else: the pale root mark and the ribbon at the foot. */
export const Backdrop = () => (
  <>
    <Image fixed src={watermarkPng()} style={s.mark} />
    <Svg fixed style={s.ribbon} viewBox={RIBBON.viewBox} preserveAspectRatio="none">
      <Path d={RIBBON.yellow} stroke={BRAND.yellow} strokeWidth={RIBBON.stroke} fill="none" />
      <Path d={RIBBON.green} stroke={BRAND.green} strokeWidth={RIBBON.stroke} fill="none" />
    </Svg>
  </>
);

/** The letter in the current layout (every accepted template id prints it). */
export function LetterDocument({ snap, images }: { snap: LetterSnapshot; images: LetterImages }) {
  const [admission, ...rest] = snap.sections;
  const fees = splitFees(snap.fees);
  return (
    <Document title={snap.title} author={snap.institution.name}>
      <Page size="A4" style={[f.page, s.page]}>
        <Backdrop />
        <Head
          name={snap.institution.name}
          lines={[snap.institution.address, snap.institution.phone]}
          logo={images.logo}
          letterhead={images.letterhead}
        />
        <TitleRow title={snap.title} />

        <Sec title={admission.title} first />
        <View style={{ flexDirection: "row", gap: GUTTER }}>
          <View style={{ flex: 1 }}>
            {admission.rows.map((r) => (
              <View key={r.label} style={f.row}>
                <Field label={r.label} value={r.value} width={WIDTH - PHOTO.width - GUTTER} />
              </View>
            ))}
          </View>
          {images.photo ? (
            <Image src={images.photo} style={s.photo} />
          ) : (
            <View style={s.photoBox}>
              <Text style={f.small}>Photo of student</Text>
            </View>
          )}
        </View>

        {rest.map((sec) => (
          <View key={sec.title}>
            <Sec title={sec.title} />
            <Rows rows={sec.rows} />
          </View>
        ))}

        <View wrap={false}>
          <FeeHead />
          <View style={{ flexDirection: "row", gap: GUTTER }}>
            {[fees.left, fees.right].map((col, i) => (
              <View key={i} style={{ width: HALF }}>
                {col.map((l) => (
                  <Line key={l.label} label={l.label} value={l.value} total={l.label === "Total fee"} />
                ))}
              </View>
            ))}
          </View>
          {fees.discounts.map((d) => (
            <View key={d.label} style={f.row} wrap={false}>
              <Text style={{ width: LABEL }}>{d.label}</Text>
              <Text style={f.value}>{d.value}</Text>
            </View>
          ))}
        </View>

        <Signs left="Signature (parent)" right="Signature (admission office)" />
      </Page>
    </Document>
  );
}

export function renderLetterPdf(snap: LetterSnapshot, images: LetterImages, template: string) {
  if (!LETTER_TEMPLATES.includes(template)) throw new Error(`No renderer for template ${template}`);
  return renderToBuffer(<LetterDocument snap={snap} images={images} />);
}
