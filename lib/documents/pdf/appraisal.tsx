// A finished appraisal as an A4 PDF (H10), on the documents' frame (frame.tsx). Every value comes from the snapshot.
import { Document, Page, renderToBuffer, Text } from "@react-pdf/renderer";
import { APPRAISAL_TEMPLATE, appraisalFacts, type AppraisalSnapshot } from "../appraisal";
import { f, Facts, Foot, Head, Line, Sec, TitleRow } from "./frame";

export function renderAppraisalPdf(snap: AppraisalSnapshot, logo: Buffer | null) {
  if (snap.template !== APPRAISAL_TEMPLATE) throw new Error(`No renderer for template ${snap.template}`);
  const a = appraisalFacts(snap);
  return renderToBuffer(
    <Document title="Appraisal" author={snap.institution.name}>
      <Page size="A4" style={f.page}>
        <Head name={snap.institution.name} lines={[]} logo={logo} />
        <TitleRow title="APPRAISAL" meta={[["Period", a.period]]} />
        <Facts items={a.facts} />
        <Sec title="Marks, out of 5" />
        {snap.marks.map((m, i) => (
          <Line key={i} label={m.point} value={String(m.mark)} />
        ))}
        <Line label="Average" value={a.average} total />
        <Sec title="What went well" />
        <Text style={{ marginTop: 4 }}>{snap.wentWell}</Text>
        <Sec title="What to improve" />
        <Text style={{ marginTop: 4 }}>{snap.improve}</Text>
        <Foot id={`${snap.name} ${a.period}`} />
      </Page>
    </Document>,
  );
}
