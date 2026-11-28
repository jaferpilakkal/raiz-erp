// The refund letter and the credit note as A4 PDFs (plan M14 decision 6, wireframe F5). Text nodes only; every value
// comes from the stored snapshot. `copy` draws the COPY mark on every print after the first (requirements P2.11).
/* eslint-disable jsx-a11y/alt-text -- react-pdf's <Image> is a PDF image, not an HTML img; it has no alt */
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { CreditNoteSnapshot, RefundLetterSnapshot } from "../refund";
import { BRAND, POPPINS, POPPINS_BOLD } from "./brand";

const s = StyleSheet.create({
  page: { padding: 40, ...POPPINS, fontSize: 9.5, color: BRAND.ink, lineHeight: 1.4 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  logo: { width: 48, height: 48, objectFit: "contain" },
  name: { ...POPPINS_BOLD, fontSize: 13, color: BRAND.deep },
  muted: { color: BRAND.muted },
  right: { textAlign: "right", color: BRAND.muted },
  title: {
    textAlign: "center",
    ...POPPINS_BOLD,
    fontSize: 12,
    letterSpacing: 0.8,
    marginVertical: 12,
    color: BRAND.purple,
  },
  para: { marginBottom: 8 },
  meta: { flexDirection: "row", gap: 6, paddingVertical: 1.5 },
  k: { width: 90, color: BRAND.muted },
  v: { flex: 1 },
  row: { flexDirection: "row", gap: 6, paddingVertical: 2, borderBottomWidth: 0.5, borderBottomColor: BRAND.line },
  grow: { flex: 1 },
  amount: { width: 80, textAlign: "right" },
  bold: POPPINS_BOLD,
  box: { marginTop: 10, borderWidth: 0.5, borderColor: BRAND.line, padding: 8 },
  vat: { marginTop: 10, alignSelf: "flex-end", width: 220 },
  sign: {
    marginTop: 36,
    alignSelf: "flex-end",
    width: 170,
    borderTopWidth: 0.8,
    borderTopColor: BRAND.ink,
    paddingTop: 4,
    color: BRAND.muted,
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

const Meta = ({ a, b }: { a: string; b: string }) => (
  <View style={s.meta}>
    <Text style={s.k}>{a}</Text>
    <Text style={s.v}>{b}</Text>
  </View>
);

const Copy = ({ on }: { on: boolean }) =>
  on ? (
    <Text style={s.copy} fixed>
      COPY
    </Text>
  ) : null;

export function RefundLetterDocument({
  snap,
  logo,
  copy,
}: {
  snap: RefundLetterSnapshot;
  logo: Buffer | null;
  copy: boolean;
}) {
  return (
    <Document title={`Refund letter ${snap.creditNoteNo}`} author={snap.institution.name}>
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          {logo && <Image src={logo} style={s.logo} />}
          <Text style={[s.name, s.grow]}>{snap.institution.name}</Text>
          <Text style={s.right}>
            {snap.date} · Credit note {snap.creditNoteNo}
          </Text>
        </View>
        <Text style={s.title}>{snap.title}</Text>
        <Text style={s.para}>{snap.greeting}</Text>
        <Text style={s.para}>{snap.body}</Text>
        <View style={s.box}>
          <Meta a="Reason" b={snap.reason} />
          <Meta a="Paid back by" b={snap.paidBack} />
          <Meta a="Amount before VAT · VAT 5%" b={`${snap.vat.before} · ${snap.vat.vat}`} />
          <View style={s.meta}>
            <Text style={[s.k, s.bold]}>Refunded</Text>
            <Text style={[s.v, s.bold]}>{snap.refunded}</Text>
          </View>
        </View>
        <Text style={s.sign}>Received by parent · Signature · Accounts Dept.</Text>
        <Copy on={copy} />
      </Page>
    </Document>
  );
}

export function CreditNoteDocument({
  snap,
  logo,
  copy,
}: {
  snap: CreditNoteSnapshot;
  logo: Buffer | null;
  copy: boolean;
}) {
  const i = snap.institution;
  const st = snap.student;
  return (
    <Document title={`Credit note ${snap.creditNoteNo}`} author={i.name}>
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          {logo && <Image src={logo} style={s.logo} />}
          <View>
            <Text style={s.name}>{i.name}</Text>
            <Text style={s.muted}>{[i.address, i.trn && `TRN ${i.trn}`].filter(Boolean).join(" · ")}</Text>
          </View>
        </View>
        <Text style={s.title}>{snap.title}</Text>
        <Meta a="Credit note no." b={snap.creditNoteNo} />
        <Meta a="Date" b={snap.date} />
        <Meta a="Student" b={`${st.name} · ${st.admissionNo}`} />
        <Meta a="Parent" b={st.parent} />
        <Meta a="Grade" b={st.grade} />
        <Meta a="Academic year" b={st.year} />
        <Text style={[s.para, s.bold, { marginTop: 10 }]}>{snap.reverses}</Text>
        <View style={s.vat} wrap={false}>
          <View style={s.row}>
            <Text style={s.grow}>Amount before VAT</Text>
            <Text style={s.amount}>{snap.vat.before}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.grow}>VAT 5%</Text>
            <Text style={s.amount}>{snap.vat.vat}</Text>
          </View>
          <View style={s.row}>
            <Text style={[s.grow, s.bold]}>Total credited</Text>
            <Text style={[s.amount, s.bold]}>{snap.vat.total}</Text>
          </View>
        </View>
        <Copy on={copy} />
      </Page>
    </Document>
  );
}

export const renderRefundLetterPdf = (snap: RefundLetterSnapshot, logo: Buffer | null, copy: boolean) =>
  renderToBuffer(<RefundLetterDocument snap={snap} logo={logo} copy={copy} />);

export const renderCreditNotePdf = (snap: CreditNoteSnapshot, logo: Buffer | null, copy: boolean) =>
  renderToBuffer(<CreditNoteDocument snap={snap} logo={logo} copy={copy} />);
