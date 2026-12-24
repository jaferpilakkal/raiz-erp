// The leaving certificate as one A4 page (stage 5, Y10), on the documents' frame (frame.tsx). Text nodes only; every
// value comes from the stored snapshot. The words and the layout follow the school's own sample once it has come.
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { CERTIFICATE_TEMPLATE, type CertificateSnapshot } from "../certificate";
import { fit, SIZE } from "./brand";
import { f, Head, Signs, TitleRow, WIDTH } from "./frame";

/** Every layout still drawn: a stored version keeps the one it was made with (ADR-008). */
export const CERTIFICATE_TEMPLATES: string[] = [CERTIFICATE_TEMPLATE];

const LABEL = 150;

export const CertificateDocument = ({ snap, logo }: { snap: CertificateSnapshot; logo: Buffer | null }) => (
  <Document title={`Leaving certificate ${snap.number}`} author={snap.institution.name}>
    <Page size="A4" style={f.page}>
      <Head name={snap.institution.name} lines={[]} logo={logo} />
      <TitleRow
        title="Leaving certificate"
        meta={[
          ["Number", snap.number],
          ["Date", snap.date],
        ]}
      />
      <View style={{ marginTop: 10 }}>
        {snap.rows.map(({ label, value }) => (
          <View key={label} style={[f.row, { paddingVertical: 6 }]}>
            <Text style={[f.label, { width: LABEL, fontSize: SIZE.data }]}>{label}</Text>
            <Text style={[f.value, { fontSize: fit(value, WIDTH - LABEL, SIZE.prose) }]}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ marginTop: 40 }}>
        <Signs left={<Text> </Text>} right="Signature and stamp of the school" />
      </View>
    </Page>
  </Document>
);

export const renderCertificatePdf = (snap: CertificateSnapshot, logo: Buffer | null) =>
  renderToBuffer(<CertificateDocument snap={snap} logo={logo} />);
