// The receipt (TAX INVOICE) as an A4 PDF (plan M12, wireframe F4). Text nodes only (standards §1.4); every value comes
// from the stored snapshot. `copy` draws the COPY mark on every print after the first (requirements P2.11).
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReceiptSnapshot } from "../receipt";
import { BRAND, POPPINS, POPPINS_BOLD } from "./brand";

const s = StyleSheet.create({
  page: { padding: 34, ...POPPINS, fontSize: 8.5, color: BRAND.ink, lineHeight: 1.3 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  logo: { width: 44, height: 44, objectFit: "contain" },
  name: { ...POPPINS_BOLD, fontSize: 13, color: BRAND.deep },
  muted: { color: BRAND.muted },
  title: {
    textAlign: "center",
    ...POPPINS_BOLD,
    fontSize: 12,
    letterSpacing: 0.8,
    marginVertical: 8,
    color: BRAND.purple,
  },
  meta: { flexDirection: "row", gap: 6, paddingVertical: 1.5 },
  k: { width: 70, color: BRAND.muted },
  v: { flex: 1 },
  term: {
    ...POPPINS_BOLD,
    fontSize: 8.5,
    color: BRAND.deep,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.green,
    paddingBottom: 2,
    marginTop: 12,
    marginBottom: 3,
  },
  sub: { ...POPPINS_BOLD, fontSize: 8, color: BRAND.deep, marginTop: 8, marginBottom: 2 },
  row: { flexDirection: "row", gap: 6, paddingVertical: 2, borderBottomWidth: 0.5, borderBottomColor: BRAND.line },
  grow: { flex: 1 },
  amount: { width: 70, textAlign: "right" },
  bold: POPPINS_BOLD,
  c1: { width: 62 },
  c2: { width: 108 },
  c3: { flex: 1 },
  vat: { marginTop: 10, alignSelf: "flex-end", width: 220 },
  words: { marginTop: 10 },
  foot: { marginTop: 10, color: BRAND.muted },
  sign: {
    marginTop: 28,
    alignSelf: "flex-end",
    width: 150,
    borderTopWidth: 0.8,
    borderTopColor: BRAND.ink,
    paddingTop: 4,
    color: BRAND.muted,
  },
  cancelled: {
    position: "absolute",
    top: 150,
    left: 60,
    fontSize: 26,
    textAlign: "center",
    ...POPPINS_BOLD,
    color: BRAND.red,
    opacity: 0.55,
    borderWidth: 3,
    borderColor: BRAND.red,
    padding: 8,
    transform: "rotate(-20deg)",
  },
  copy: {
    position: "absolute",
    top: 330,
    left: 120,
    fontSize: 90,
    ...POPPINS_BOLD,
    color: BRAND.line,
    opacity: 0.45,
    transform: "rotate(-30deg)",
  },
});

const Meta = ({ a, b }: { a: [string, string]; b?: [string, string] }) => (
  <View style={s.meta}>
    <Text style={s.k}>{a[0]}</Text>
    <Text style={s.v}>{a[1]}</Text>
    {b && <Text style={s.k}>{b[0]}</Text>}
    {b && <Text style={s.v}>{b[1]}</Text>}
  </View>
);

type Cancelled = { creditNoteNo: string } | null;

export function ReceiptDocument({
  snap,
  logo,
  copy,
  cancelled = null,
}: {
  snap: ReceiptSnapshot;
  logo: Buffer | null;
  copy: boolean;
  cancelled?: Cancelled;
}) {
  const i = snap.institution;
  const bank = [
    i.bank.name,
    i.bank.accountName,
    i.bank.accountNo && `Account ${i.bank.accountNo}`,
    i.bank.iban && `IBAN ${i.bank.iban}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Document title={`Tax invoice ${snap.invoiceNo}`} author={i.name}>
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          {logo && <Image src={logo} style={s.logo} />}
          <View>
            <Text style={s.name}>{i.name}</Text>
            <Text style={s.muted}>{[i.address, `TRN ${i.trn}`].filter(Boolean).join(" · ")}</Text>
          </View>
        </View>
        <Text style={s.title}>{snap.title}</Text>
        <Meta a={["Invoice no.", snap.invoiceNo]} b={["Date", snap.date]} />
        <Meta a={["Student", snap.student.name]} b={["Adm. no.", snap.student.admissionNo]} />
        <Meta a={["Parent", snap.student.parent]} b={["Grade", snap.student.grade]} />
        <Meta a={["Academic year", snap.student.year]} b={snap.received ? ["Received", snap.received] : undefined} />

        {snap.terms.map((t) => (
          <View key={t.n}>
            <Text style={s.term}>{t.heading}</Text>
            <View style={s.row}>
              <Text style={[s.grow, s.muted]}>Particular</Text>
              <Text style={[s.amount, s.muted]}>Amount</Text>
            </View>
            {t.lines.map((l) => (
              <View key={l.label} style={s.row} wrap={false}>
                <View style={s.grow}>
                  <Text>{l.label}</Text>
                  {l.note && <Text style={s.muted}>{l.note}</Text>}
                </View>
                <Text style={s.amount}>{l.value}</Text>
              </View>
            ))}
            <View style={s.row}>
              <Text style={[s.grow, s.bold]}>Term {t.n} total</Text>
              <Text style={[s.amount, s.bold]}>{t.total}</Text>
            </View>

            <Text style={s.sub}>Payments for Term {t.n}</Text>
            {t.payments.map((p) => (
              <View key={p.no} style={s.row} wrap={false}>
                <Text style={s.c1}>{p.date}</Text>
                <Text style={s.c2}>{p.no}</Text>
                <Text style={s.c3}>{p.mode}</Text>
                <Text style={s.amount}>{p.amount}</Text>
              </View>
            ))}
            <View style={s.row} wrap={false}>
              <Text style={[s.grow, s.bold]}>Total paid</Text>
              <Text style={[s.amount, s.bold]}>{t.totalPaid}</Text>
            </View>
            <View style={s.row} wrap={false}>
              <Text style={s.grow}>Pending for Term {t.n}</Text>
              <Text style={s.amount}>{t.pending}</Text>
            </View>
          </View>
        ))}

        <View style={s.vat} wrap={false}>
          <Text style={s.sub}>This payment</Text>
          <View style={s.row}>
            <Text style={s.grow}>Amount before VAT</Text>
            <Text style={s.amount}>{snap.vat.before}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.grow}>VAT 5%</Text>
            <Text style={s.amount}>{snap.vat.vat}</Text>
          </View>
          <View style={s.row}>
            <Text style={[s.grow, s.bold]}>Total paid</Text>
            <Text style={[s.amount, s.bold]}>{snap.vat.total}</Text>
          </View>
        </View>

        <Text style={s.words}>
          {snap.words} · {snap.paidBy}
        </Text>
        <Text style={s.foot}>
          Year: {snap.year.total} · paid {snap.year.paid}
          {snap.year.next ? ` · ${snap.year.next}` : ""}
        </Text>
        {bank && <Text style={s.foot}>Bank: {bank}</Text>}
        <Text style={s.sign}>Signature · Accounts Dept.</Text>
        {cancelled && (
          <Text style={s.cancelled} fixed>
            {`CANCELLED\n${cancelled.creditNoteNo}`}
          </Text>
        )}
        {copy && (
          <Text style={s.copy} fixed>
            COPY
          </Text>
        )}
      </Page>
    </Document>
  );
}

export const renderReceiptPdf = (
  snap: ReceiptSnapshot,
  logo: Buffer | null,
  copy: boolean,
  cancelled: Cancelled = null,
) => renderToBuffer(<ReceiptDocument snap={snap} logo={logo} copy={copy} cancelled={cancelled} />);
