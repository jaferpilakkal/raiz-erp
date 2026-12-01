// ID and OT cards as A4 sheets, 8 per page (requirements §4.9, wireframe screen 9). Text nodes only (standards §1.4);
// every value comes from the stored snapshot, the photo from private Storage, the QR from the admission number.
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { CardRow, CardSnapshot } from "../cards";
import { BRAND, lineCount, markWhitePng, POPPINS, POPPINS_BOLD } from "./brand";

/** `template`: the layout the card was made with (ADR-008). */
export type PrintedCard = { snap: CardSnapshot; photo: Buffer | null; qr: Buffer; template: string };

/**
 * card-3 is the 1 Dec 2026 redesign; card-1 and card-2 are on test cards only and print in this layout.
 * shortcut: the older ids render as card-3 until the go-live wipe (runbook B11) removes the last test card; from then
 * on a layout change keeps the old renderer (ADR-008).
 */
export const CARD_TEMPLATES = ["card-1", "card-2", "card-3"];

const MM = 72 / 25.4;
const W = 85.6 * MM; // CR80, the size of a bank card
const H = 54 * MM;
const GAP = 5 * MM;
export const PER_PAGE = 8; // 2 across, 4 down
const A4 = { w: 210 * MM, h: 297 * MM };
const X0 = (A4.w - 2 * W - GAP) / 2;
const Y0 = (A4.h - 4 * H - 3 * GAP) / 2;
const PAD = 3 * MM; // the card's inner margin
const BAND = 7.5 * MM;
const TOP = BAND + 0.5 * MM + PAD; // where the body starts, under the band and its ribbon
const PHOTO = { width: 25 * MM, height: 31.25 * MM }; // 4:5
const QR = 17 * MM; // scans from a phone at arm's length
const QR_TOP = TOP + PHOTO.height - QR; // bottom-aligned with the photo, on both cards

const s = StyleSheet.create({
  // the solid keyline is the cut line
  card: { position: "absolute", width: W, height: H, borderWidth: 0.4, borderColor: BRAND.line },
  band: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: BAND,
    paddingHorizontal: PAD,
    backgroundColor: BRAND.deep,
  },
  mark: { width: 13, height: 13 },
  header: { ...POPPINS_BOLD, fontSize: 7, color: "#ffffff", letterSpacing: 0.2, flex: 1 },
  ribbon: { flexDirection: "row", height: 0.5 * MM },
  photo: { position: "absolute", top: TOP, left: PAD, ...PHOTO, objectFit: "cover" },
  photoBox: {
    position: "absolute",
    top: TOP,
    left: PAD,
    ...PHOTO,
    borderWidth: 0.5,
    borderColor: BRAND.line,
    justifyContent: "center",
    alignItems: "center",
  },
  text: { position: "absolute", top: TOP - 1, right: PAD },
  k: { ...POPPINS, fontSize: 5.5, color: BRAND.muted, lineHeight: 1.25 },
  v: { ...POPPINS_BOLD, fontSize: 8.5, color: BRAND.ink, lineHeight: 1.2, marginBottom: 4 },
  name: { ...POPPINS_BOLD, color: BRAND.deep, lineHeight: 1.15, marginBottom: 4 },
  qr: { position: "absolute", top: QR_TOP, right: PAD, width: QR, height: QR },
  foot: { ...POPPINS, position: "absolute", bottom: 2.5 * MM, left: PAD, fontSize: 5.5, color: BRAND.muted },
});

const Value = ({ r }: { r: CardRow }) => (
  <View>
    <Text style={s.k}>{r.label}</Text>
    <Text style={s.v}>{r.value || "–"}</Text>
  </View>
);

function Card({ c, at }: { c: PrintedCard; at: number }) {
  const place = { left: X0 + (at % 2) * (W + GAP), top: Y0 + Math.floor(at / 2) * (H + GAP) };
  const id = "photo" in c.snap; // only the ID card prints a photo
  const [first, ...rest] = c.snap.rows;
  const width = W - 2 * PAD - (id ? PHOTO.width + PAD : 0); // the text block, right of the photo
  const beside = width - QR - PAD; // the rows under the name sit left of the QR
  // the name has the block's full width; one that needs three lines at 11 pt steps down a size
  const size = lineCount(first.value, width, 11, true) <= 2 ? 11 : 8.5;
  return (
    <View style={[s.card, place]}>
      <View style={s.band}>
        <Image src={markWhitePng()} style={s.mark} />
        <Text style={s.header}>{c.snap.header}</Text>
      </View>
      <View style={s.ribbon}>
        <View style={{ flex: 1, backgroundColor: BRAND.yellow }} />
        <View style={{ flex: 1, backgroundColor: BRAND.green }} />
      </View>
      {id &&
        (c.photo ? (
          <Image src={c.photo} style={s.photo} />
        ) : (
          <View style={s.photoBox}>
            <Text style={s.k}>Photo</Text>
          </View>
        ))}
      <View style={[s.text, { width }]}>
        <Text style={s.k}>{first.label}</Text>
        <Text style={[s.name, { fontSize: size }]}>{first.value}</Text>
        {id ? (
          <View style={{ width: beside }}>
            {rest.map((r) => (
              <Value key={r.label} r={r} />
            ))}
          </View>
        ) : (
          // OT: class and area side by side, the parent under them
          <View style={{ width: beside }}>
            <View style={{ flexDirection: "row", gap: PAD }}>
              {rest
                .filter((r) => r.label !== "Parent")
                .map((r) => (
                  <View key={r.label} style={{ flex: 1 }}>
                    <Value r={r} />
                  </View>
                ))}
            </View>
            {rest
              .filter((r) => r.label === "Parent")
              .map((r) => (
                <Value key={r.label} r={r} />
              ))}
          </View>
        )}
      </View>
      <Image src={c.qr} style={s.qr} />
      <Text style={s.foot}>{c.snap.footer}</Text>
    </View>
  );
}

/** The cards in the order given, 8 to an A4 page; print at 100% (actual size) and cut along the keylines. */
export function renderCardsPdf(cards: PrintedCard[], title: string) {
  const unknown = cards.find((c) => !CARD_TEMPLATES.includes(c.template));
  if (unknown) throw new Error(`No renderer for template ${unknown.template}`);
  const pages = Array.from({ length: Math.ceil(cards.length / PER_PAGE) }, (_, p) =>
    cards.slice(p * PER_PAGE, (p + 1) * PER_PAGE),
  );
  return renderToBuffer(
    <Document title={title}>
      {pages.map((page, p) => (
        <Page key={p} size="A4">
          {page.map((c, i) => (
            <Card key={i} c={c} at={i} />
          ))}
        </Page>
      ))}
    </Document>,
  );
}
