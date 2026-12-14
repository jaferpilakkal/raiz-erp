// Salary slips as A4 PDFs (H8), one page a person, on the documents' frame (frame.tsx). Every value comes from the line.
import { Document, Page, renderToBuffer, View } from "@react-pdf/renderer";
import { slipOf, SLIP_TEMPLATE, type SlipLine } from "../slip";
import { f, Facts, Head, Line, MoneyBox, Sec, TitleRow } from "./frame";

export function renderSlipsPdf(slips: SlipLine[], logo: Buffer | null) {
  const unknown = slips.find((s) => s.snapshot.template !== SLIP_TEMPLATE);
  if (unknown) throw new Error(`No renderer for template ${unknown.snapshot.template}`);
  const school = slips[0].snapshot.institution.name;
  return renderToBuffer(
    <Document title={slips.length === 1 ? "Salary slip" : "Salary slips"} author={school}>
      {slips.map((slip, n) => {
        const s = slipOf(slip);
        return (
          <Page key={n} size="A4" style={f.page}>
            <Head name={slip.snapshot.institution.name} lines={[]} logo={logo} />
            <TitleRow title={s.title} meta={[["Month", s.month]]} />
            <Facts items={s.facts} />
            <Sec title="Pay" />
            {s.pay.map((l, i) => (
              <Line key={i} {...l} />
            ))}
            <Line label="The month's pay" value={s.total} strong />
            {s.off.length > 0 && <Sec title="Taken off" />}
            {s.off.map((l, i) => (
              <Line key={i} {...l} />
            ))}
            <View style={{ alignItems: "flex-end", marginTop: 14 }}>
              <MoneyBox rows={[]} total={["To receive (AED)", s.net]} />
            </View>
          </Page>
        );
      })}
    </Document>,
  );
}
