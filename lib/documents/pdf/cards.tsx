// ID and OT cards as A4 sheets, 8 per page (requirements §4.9, wireframe screen 9). Text nodes only (standards §1.4);
// every value comes from the stored snapshot, the photo from private Storage, the QR from the admission number.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { CardSnapshot } from "../cards";
import { BRAND, markPng, POPPINS, POPPINS_BOLD } from "./brand";

/** `template`: the layout the card was made with (ADR-008). */
export type PrintedCard = { snap: CardSnapshot; photo: Buffer | null; qr: Buffer; template: string };

const MM = 72 / 25.4;
const W = 85.6 * MM; // CR80, the size of a bank card
const H = 54 * MM;
const GAP = 5 * MM;
export const PER_PAGE = 8; // 2 across, 4 down
const A4 = { w: 210 * MM, h: 297 * MM };
const X0 = (A4.w - 2 * W - GAP) / 2;
const Y0 = (A4.h - 4 * H - 3 * GAP) / 2;

/** What differs between the templates: card-1 is the first, grey Helvetica one; card-2 is the Raiz brand. */
type Theme = {
  regular: { fontFamily: string; fontWeight?: number };
  bold: { fontFamily: string; fontWeight?: number };
  mut: string;
  line: string;
  band: string; // the header's fill
  bandInk: string;
  value: string;
  brand: boolean; // the root mark in the header and the yellow-and-green rule under it
};
const THEMES: Record<string, Theme> = {
  "card-1": {
    regular: { fontFamily: "Helvetica" },
    bold: { fontFamily: "Helvetica-Bold" },
    mut: "#6b6b75",
    line: "#b8b8c0",
    band: "#eeeef2",
    bandInk: "#1f1f24",
    value: "#1f1f24",
    brand: false,
  },
  "card-2": {
    regular: POPPINS,
    bold: POPPINS_BOLD,
    mut: BRAND.muted,
    line: BRAND.line,
    band: BRAND.deep,
    bandInk: "#ffffff",
    value: BRAND.deep,
    brand: true,
  },
};
export const CARD_TEMPLATES = Object.keys(THEMES);

const styles = (t: Theme) =>
  StyleSheet.create({
    // the dashed border is the cut line
    card: { position: "absolute", width: W, height: H, borderWidth: 0.6, borderColor: t.line, borderStyle: "dashed" },
    top: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: t.band,
      paddingVertical: 4,
      paddingHorizontal: 7,
    },
    header: { ...t.bold, fontSize: 7.5, color: t.bandInk, flex: 1 },
    mark: { width: 13, height: 13 },
    ribbon: { flexDirection: "row", height: 1.6 },
    mid: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 7 },
    photo: { width: 22 * MM, height: 27 * MM, objectFit: "cover" },
    photoBox: {
      width: 22 * MM,
      height: 27 * MM,
      borderWidth: 0.6,
      borderColor: t.line,
      borderStyle: "dashed",
      justifyContent: "center",
      alignItems: "center",
    },
    rows: { flex: 1 },
    k: { ...t.regular, color: t.mut, fontSize: 6.5 },
    v: { ...t.bold, fontSize: 9, marginBottom: 4, color: t.value },
    qr: { width: 23 * MM, height: 23 * MM },
    bot: {
      ...t.regular,
      borderTopWidth: 0.5,
      borderTopColor: t.line,
      paddingVertical: 3,
      textAlign: "center",
      color: t.mut,
      fontSize: 6.5,
    },
  });
type Styles = ReturnType<typeof styles>;
const sheetStyle = { fontSize: 7.5 }; // every text sets its own font and colour: one sheet may mix templates
const SHEETS = Object.fromEntries(Object.entries(THEMES).map(([k, t]) => [k, [styles(t), t] as const]));

/** Names break only at spaces: react-pdf's default hyphenation would print "Abdul-rahman" for Abdulrahman. */
const whole = (word: string) => [word];

function Card({ c, at }: { c: PrintedCard; at: number }) {
  const [s, t]: readonly [Styles, Theme] = SHEETS[c.template];
  const place = { left: X0 + (at % 2) * (W + GAP), top: Y0 + Math.floor(at / 2) * (H + GAP) };
  const id = "photo" in c.snap; // only the ID card prints a photo
  return (
    <View style={[s.card, place]}>
      <View style={s.top}>
        {t.brand && <Image src={markPng()} style={s.mark} />}
        <Text style={s.header}>{c.snap.header}</Text>
      </View>
      {t.brand && (
        <View style={s.ribbon}>
          <View style={{ flex: 1, backgroundColor: BRAND.yellow }} />
          <View style={{ flex: 1, backgroundColor: BRAND.green }} />
        </View>
      )}
      <View style={s.mid}>
        {id &&
          (c.photo ? (
            <Image src={c.photo} style={s.photo} />
          ) : (
            <View style={s.photoBox}>
              <Text style={s.k}>Photo</Text>
            </View>
          ))}
        <View style={s.rows}>
          {c.snap.rows.map((r) => (
            <View key={r.label}>
              <Text style={s.k}>{r.label}</Text>
              <Text style={s.v} hyphenationCallback={whole}>
                {r.value}
              </Text>
            </View>
          ))}
        </View>
        <Image src={c.qr} style={s.qr} />
      </View>
      <Text style={s.bot}>{c.snap.footer}</Text>
    </View>
  );
}

/** The cards in the order given, 8 to an A4 page; print at 100% (actual size) and cut along the dashed lines. */
export function renderCardsPdf(cards: PrintedCard[], title: string) {
  const unknown = cards.find((c) => !SHEETS[c.template]);
  if (unknown) throw new Error(`No renderer for template ${unknown.template}`);
  const pages = Array.from({ length: Math.ceil(cards.length / PER_PAGE) }, (_, p) =>
    cards.slice(p * PER_PAGE, (p + 1) * PER_PAGE),
  );
  return renderToBuffer(
    <Document title={title}>
      {pages.map((page, p) => (
        <Page key={p} size="A4" style={sheetStyle}>
          {page.map((c, i) => (
            <Card key={i} c={c} at={i} />
          ))}
        </Page>
      ))}
    </Document>,
  );
}
