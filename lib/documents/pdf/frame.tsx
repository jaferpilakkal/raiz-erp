// The A4 documents' shared frame (docs/plans/doc-redesign.md): the margins and grid, the head as the Raiz letterhead
// draws it (name and address left, logo right, a purple rule), the title row with the document's number and date,
// section headings, ruled rows, the money box, signatures, and the COPY and CANCELLED marks (drawn, never stored).
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Image, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { BRAND, FIGURES, FIGURES_BOLD, fit, POPPINS, POPPINS_BOLD, SIZE } from "./brand";

export const A4 = { width: 595.28, height: 841.89 };
const A4_WIDTH = A4.width;
export const MARGIN = { top: 40, x: 51, bottom: 40 }; // 14 mm, 18 mm, 14 mm
export const WIDTH = A4_WIDTH - 2 * MARGIN.x; // the text block, 174 mm
export const GUTTER = 18;
export const HALF = (WIDTH - GUTTER) / 2;
export const LABEL = 122; // a field's label column: the letter's longest label, "Pick/drop point (villa address)"
export const LABEL_RIGHT = 84; // the right half's labels are short ("WhatsApp number"), so its values get the room
export const AMOUNT = 64; // the amount column of a table
export const TRACK = 0.9; // the section heads' tracking
const PAD = 1.8; // above and below the text of a ruled row
/** One ruled row of data, so a box beside rows (the letter's photo) can match their height exactly. */
export const ROW = SIZE.data * 1.25 + 2 * PAD + 0.5;

export const f = StyleSheet.create({
  page: {
    paddingTop: MARGIN.top,
    paddingHorizontal: MARGIN.x,
    paddingBottom: MARGIN.bottom,
    ...POPPINS,
    fontSize: SIZE.data,
    color: BRAND.ink,
    lineHeight: 1.25,
  },
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: GUTTER,
    paddingBottom: 9,
    borderBottomWidth: 1.5,
    borderBottomColor: BRAND.purple,
    marginBottom: 14,
  },
  name: { ...POPPINS_BOLD, fontSize: SIZE.name, color: BRAND.deep, lineHeight: 1.4 },
  small: { fontSize: SIZE.label, color: BRAND.muted, lineHeight: 1.4 },
  logo: { height: 34, width: 136, objectFit: "contain", objectPositionX: "100%" },
  // edge to edge across the top, as the designer's letterhead page prints it
  letterhead: {
    width: A4_WIDTH,
    maxHeight: 130,
    marginTop: -MARGIN.top,
    marginLeft: -MARGIN.x,
    objectFit: "contain",
    objectPositionX: 0,
    marginBottom: 10,
  },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  title: { ...POPPINS_BOLD, fontSize: SIZE.title, letterSpacing: 0.6, color: BRAND.purple, lineHeight: 1.2 },
  sec: {
    ...POPPINS_BOLD,
    fontSize: SIZE.label,
    letterSpacing: TRACK,
    textTransform: "uppercase",
    color: BRAND.purple,
    paddingBottom: 3,
    borderBottomWidth: 0.75,
    borderBottomColor: BRAND.deep,
    marginTop: 8,
  },
  row: { flexDirection: "row", paddingVertical: PAD, borderBottomWidth: 0.5, borderBottomColor: BRAND.hair },
  label: { paddingRight: 8, fontSize: SIZE.label, color: BRAND.muted, paddingTop: 1 },
  value: { flex: 1, paddingRight: 4 }, // react-pdf may set a line up to a space-shrink past its box
  head2: { fontSize: SIZE.label, color: BRAND.muted },
  amount: { width: AMOUNT, textAlign: "right", ...FIGURES },
  bold: POPPINS_BOLD,
  boldFigures: FIGURES_BOLD,
  total: { ...POPPINS_BOLD, color: BRAND.deep, borderBottomWidth: 0, borderTopWidth: 0.75, borderTopColor: BRAND.ink },
  caption: { ...POPPINS_BOLD, color: BRAND.deep, marginTop: 10, marginBottom: 1 },
  signs: { flexDirection: "row", gap: GUTTER, marginTop: 26, alignItems: "flex-end" },
  sign: {
    width: HALF,
    borderTopWidth: 0.75,
    borderTopColor: BRAND.ink,
    paddingTop: 3,
    fontSize: SIZE.label,
    color: BRAND.muted,
  },
  stamp: {
    ...POPPINS_BOLD,
    fontSize: SIZE.label,
    letterSpacing: 0.5, // tracked wider, a PDF reader no longer finds the word
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingTop: 1.5,
    paddingBottom: 0.5,
  },
  watermark: {
    position: "absolute",
    top: 370,
    left: 0,
    right: 0,
    textAlign: "center",
    ...POPPINS_BOLD,
    fontSize: 84,
    letterSpacing: 4,
    transform: "rotate(-30deg)",
  },
  foot: {
    position: "absolute",
    top: A4.height - 30, // from the top: with the page's line height, react-pdf places `bottom` off the page
    left: MARGIN.x,
    right: MARGIN.x,
    fontSize: 7,
    color: BRAND.muted,
    textAlign: "right",
  },
});

/** The head: an uploaded letterhead image, or the institution's name, address lines and logo as its letterhead does. */
export function Head({
  name,
  lines,
  logo,
  letterhead = null,
}: {
  name: string;
  lines: (string | undefined)[];
  logo: Buffer | null;
  letterhead?: Buffer | null;
}) {
  if (letterhead) return <Image src={letterhead} style={f.letterhead} />;
  return (
    <View style={f.head}>
      <View style={{ flex: 1 }}>
        <Text style={f.name}>{name}</Text>
        {lines.filter(Boolean).map((l) => (
          <Text key={l} style={f.small}>
            {l}
          </Text>
        ))}
      </View>
      {logo && <Image src={logo} style={f.logo} />}
    </View>
  );
}

/** A quarter of the text block: the facts' columns, and the number and date beside the title. */
export const QUARTER = (WIDTH - 3 * GUTTER) / 4;

/** The title with any marks under it on the left half; the document's number and date on the right half. */
export function TitleRow({ title, meta = [], marks }: { title: string; meta?: [string, string][]; marks?: ReactNode }) {
  return (
    <View style={f.titleRow}>
      <View style={{ width: HALF, gap: 5 }}>
        <Text style={f.title}>{title}</Text>
        {marks ? <View style={{ flexDirection: "row", gap: 6 }}>{marks}</View> : null}
      </View>
      <View style={{ width: HALF, flexDirection: "row", gap: GUTTER }}>
        {meta.map(([k, v]) => (
          <View key={k} style={{ width: QUARTER }}>
            <Text style={f.head2}>{k}</Text>
            <Text style={f.bold}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export const Sec = ({ title, first = false }: { title: string; first?: boolean }) => (
  <Text style={first ? [f.sec, { marginTop: 0 }] : f.sec} minPresenceAhead={40}>
    {title}
  </Text>
);

/** A label beside its value; `width` is the pair's share of the row (a half, or the whole row when wide). */
export const Field = ({
  label,
  value,
  width,
  labelWidth = LABEL,
}: {
  label: string;
  value: string;
  width: number;
  labelWidth?: number;
}) => (
  <View style={{ width, flexDirection: "row" }}>
    <Text style={[f.label, { width: labelWidth }]}>{label}</Text>
    <Text style={[f.value, { fontSize: fit(value, width - labelWidth, SIZE.data) }]}>{value}</Text>
  </View>
);

/** Facts as label over value, four to a line (who the document is for). */
export function Facts({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: GUTTER, rowGap: 6, marginBottom: 4 }}>
      {items.map(([k, v]) => (
        <View key={k} style={{ width: QUARTER }}>
          <Text style={f.head2}>{k}</Text>
          <Text>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/** A table line: the particular (with an optional note under it) and its amount. */
export function Line({
  label,
  note,
  value,
  strong = false,
  total = false,
}: {
  label: ReactNode;
  note?: string | null;
  value: string;
  strong?: boolean;
  total?: boolean;
}) {
  return (
    <View style={total ? [f.row, f.total] : f.row} wrap={false}>
      <View style={f.value}>
        <Text style={strong ? f.bold : undefined}>{label}</Text>
        {note ? <Text style={f.small}>{note}</Text> : null}
      </View>
      <Text style={strong || total ? [f.amount, f.boldFigures] : f.amount}>{value}</Text>
    </View>
  );
}

/** Column heads over a table; the last one sits over the amounts. */
export function Heads({ cols }: { cols: [string, number | undefined][] }) {
  return (
    <View style={[f.row, { paddingVertical: 2 }]}>
      {cols.map(([k, w], i) => (
        <Text
          key={i}
          style={[f.head2, w ? { width: w } : f.value, i === cols.length - 1 ? { textAlign: "right" } : {}]}
        >
          {k}
        </Text>
      ))}
    </View>
  );
}

/** The VAT box: the money split and its total, half the page wide; a title only where the wireframe draws one. */
export function MoneyBox({
  title,
  rows,
  total,
}: {
  title?: string;
  rows: [string, string][];
  total: [string, string];
}) {
  return (
    <View style={{ width: HALF }} wrap={false}>
      {title ? <Sec title={title} /> : <View style={{ borderTopWidth: 0.75, borderTopColor: BRAND.deep }} />}
      {rows.map(([k, v]) => (
        <Line key={k} label={k} value={v} />
      ))}
      <View style={[f.row, f.total, { paddingVertical: 3.5 }]}>
        <Text style={[f.value, { fontSize: SIZE.prose }]}>{total[0]}</Text>
        <Text style={[f.amount, f.boldFigures, { fontSize: SIZE.prose, width: AMOUNT + 12 }]}>{total[1]}</Text>
      </View>
    </View>
  );
}

/** Signature lines on the two halves; `left` may instead hold other text (the receipt's bank details). */
export function Signs({ left, right }: { left: ReactNode; right: string }) {
  return (
    <View style={f.signs} wrap={false}>
      {typeof left === "string" ? <Text style={f.sign}>{left}</Text> : <View style={{ width: HALF }}>{left}</View>}
      <Text style={f.sign}>{right}</Text>
    </View>
  );
}

const Stamp = ({ text, color }: { text: string; color: string }) => (
  <Text style={[f.stamp, { color, borderColor: color }]}>{text}</Text>
);

/** The marks' words (P2.11: drawn on the PDF, never stored): CANCELLED with its credit note's number, then COPY. */
const markWords = (copy: boolean, cancelled: string | null) => [
  ...(cancelled === null ? [] : [cancelled ? `CANCELLED · ${cancelled}` : "CANCELLED"]),
  ...(copy ? ["COPY"] : []),
];

/** COPY and CANCELLED under the title. */
export const Marks = ({ copy, cancelled }: { copy: boolean; cancelled: string | null }) => (
  <>
    {markWords(copy, cancelled).map((w) => (
      <Stamp key={w} text={w} color={w === "COPY" ? BRAND.ink : BRAND.red} />
    ))}
  </>
);

/** The same mark, pale and across every page, so a part of the document cannot pass for an original. */
export function Watermark({ copy, cancelled }: { copy: boolean; cancelled: boolean }) {
  if (!copy && !cancelled) return null;
  return (
    <Text
      fixed
      style={[f.watermark, cancelled ? { color: BRAND.red, opacity: 0.13 } : { color: BRAND.ink, opacity: 0.07 }]}
    >
      {cancelled ? "CANCELLED" : "COPY"}
    </Text>
  );
}

/**
 * The document's number, its marks and the page count at the foot of every page, printed only when it runs past one
 * page: the stamps under the title are on the first page alone, so a later page carries COPY and CANCELLED here.
 */
export function Foot({
  id,
  copy = false,
  cancelled = null,
}: {
  id: string;
  copy?: boolean;
  cancelled?: string | null;
}) {
  const line = [id, ...markWords(copy, cancelled)].join(" · ");
  return (
    <Text
      fixed
      style={f.foot}
      // a space, not "": react-pdf drops a fixed text whose first layout (before pages are counted) is empty
      render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${line} · Page ${pageNumber} of ${totalPages}` : " ")}
    />
  );
}
