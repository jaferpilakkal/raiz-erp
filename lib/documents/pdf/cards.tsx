// ID and OT cards as A4 sheets, 8 per page (requirements §4.9, wireframe screen 9). Text nodes only (standards §1.4);
// every value comes from the stored snapshot, the photo from private Storage, the QR from the admission number.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { CardSnapshot } from "../cards";

export type PrintedCard = { snap: CardSnapshot; photo: Buffer | null; qr: Buffer };

const MM = 72 / 25.4;
const W = 85.6 * MM; // CR80, the size of a bank card
const H = 54 * MM;
const GAP = 5 * MM;
export const PER_PAGE = 8; // 2 across, 4 down
const A4 = { w: 210 * MM, h: 297 * MM };
const X0 = (A4.w - 2 * W - GAP) / 2;
const Y0 = (A4.h - 4 * H - 3 * GAP) / 2;

const ink = "#1f1f24";
const mut = "#6b6b75";
const line = "#b8b8c0";
const s = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 7.5, color: ink },
  // the dashed border is the cut line
  card: { position: "absolute", width: W, height: H, borderWidth: 0.6, borderColor: line, borderStyle: "dashed" },
  top: {
    backgroundColor: "#eeeef2",
    paddingVertical: 4,
    paddingHorizontal: 7,
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
  },
  mid: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 7 },
  photo: { width: 22 * MM, height: 27 * MM, objectFit: "cover" },
  photoBox: {
    width: 22 * MM,
    height: 27 * MM,
    borderWidth: 0.6,
    borderColor: line,
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
  },
  rows: { flex: 1 },
  k: { color: mut, fontSize: 6.5 },
  v: { fontFamily: "Helvetica-Bold", fontSize: 9, marginBottom: 4 },
  qr: { width: 23 * MM, height: 23 * MM },
  bot: {
    borderTopWidth: 0.5,
    borderTopColor: line,
    paddingVertical: 3,
    textAlign: "center",
    color: mut,
    fontSize: 6.5,
  },
});

/** Names break only at spaces: react-pdf's default hyphenation would print "Abdul-rahman" for Abdulrahman. */
const whole = (word: string) => [word];

function Card({ c, at }: { c: PrintedCard; at: number }) {
  const place = { left: X0 + (at % 2) * (W + GAP), top: Y0 + Math.floor(at / 2) * (H + GAP) };
  const id = "photo" in c.snap; // only the ID card prints a photo
  return (
    <View style={[s.card, place]}>
      <Text style={s.top}>{c.snap.header}</Text>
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
  const pages = Array.from({ length: Math.ceil(cards.length / PER_PAGE) }, (_, p) =>
    cards.slice(p * PER_PAGE, (p + 1) * PER_PAGE),
  );
  return renderToBuffer(
    <Document title={title}>
      {pages.map((page, p) => (
        <Page key={p} size="A4" style={s.page}>
          {page.map((c, i) => (
            <Card key={i} c={c} at={i} />
          ))}
        </Page>
      ))}
    </Document>,
  );
}
