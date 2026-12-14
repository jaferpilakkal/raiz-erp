// The refund letter and the credit note as A4 PDFs (plan M14 decision 6, wireframe F5), on the documents' frame
// (frame.tsx). Text nodes only; every value comes from the stored snapshot. `copy` marks every print after the first
// (requirements P2.11: drawn, never stored).
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { CreditNoteSnapshot, RefundLetterSnapshot } from "../refund";
import { BRAND, SIZE } from "./brand";
import { f, Facts, Field, Head, Marks, MoneyBox, Signs, TitleRow, Watermark, WIDTH } from "./frame";

const prose = { fontSize: SIZE.prose, lineHeight: 1.5, maxWidth: 380, marginBottom: 8 };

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
      <Page size="A4" style={f.page}>
        <Head name={snap.institution.name} lines={[]} logo={logo} />
        <TitleRow
          title={snap.title}
          meta={[
            ["Date", snap.date],
            ["Credit note", snap.creditNoteNo],
          ]}
          marks={<Marks copy={copy} cancelled={null} />}
        />
        <View style={{ marginTop: 8, marginBottom: 6 }}>
          <Text style={prose}>{snap.greeting}</Text>
          <Text style={prose}>{snap.body}</Text>
        </View>
        {(
          [
            ["Reason", snap.reason],
            ["Paid back by", snap.paidBack],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={f.row}>
            <Field label={k} value={v} width={WIDTH} />
          </View>
        ))}
        <View style={{ alignItems: "flex-end", marginTop: 6 }}>
          <MoneyBox
            rows={[
              ["Amount before VAT", snap.vat.before],
              ["VAT 5%", snap.vat.vat],
            ]}
            total={["Refunded", snap.refunded]}
          />
        </View>
        <Signs left="Received by parent" right="Signature · Accounts Dept." />
        <Watermark copy={copy} cancelled={false} />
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
      <Page size="A4" style={f.page}>
        <Head name={i.name} lines={[i.address, i.phone, i.trn && `TRN ${i.trn}`]} logo={logo} />
        <TitleRow
          title={snap.title}
          meta={[
            ["Credit note no.", snap.creditNoteNo],
            ["Date", snap.date],
          ]}
          marks={<Marks copy={copy} cancelled={null} />}
        />
        <Facts
          items={[
            ["Student", st.name],
            ["Adm. no.", st.admissionNo],
            ["Parent", st.parent],
            ["Grade", st.grade],
            ["Academic year", st.year],
          ]}
        />
        <Text style={[f.bold, { fontSize: SIZE.prose, color: BRAND.deep, marginTop: 14 }]}>{snap.reverses}</Text>
        <View style={{ alignItems: "flex-end", marginTop: 12 }}>
          <MoneyBox
            rows={[
              ["Amount before VAT", snap.vat.before],
              ["VAT 5%", snap.vat.vat],
            ]}
            total={["Total credited", snap.vat.total]}
          />
        </View>
        <Watermark copy={copy} cancelled={false} />
      </Page>
    </Document>
  );
}

export const renderRefundLetterPdf = (snap: RefundLetterSnapshot, logo: Buffer | null, copy: boolean) =>
  renderToBuffer(<RefundLetterDocument snap={snap} logo={logo} copy={copy} />);

export const renderCreditNotePdf = (snap: CreditNoteSnapshot, logo: Buffer | null, copy: boolean) =>
  renderToBuffer(<CreditNoteDocument snap={snap} logo={logo} copy={copy} />);
