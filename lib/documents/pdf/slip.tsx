// Salary slips as A4 PDFs (H8), one page a person, in the owner's payslip layout (15 Dec 2026) on the Raiz letterhead
// page (the admission letter's). Every value comes from the line.
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { slipOf, SLIP_TEMPLATES, type SlipLine, type SlipRow } from "../slip";
import { BRAND, FIGURES, FIGURES_BOLD, POPPINS_BOLD, SIZE } from "./brand";
import { AMOUNT, f, Field, GUTTER, HALF, Head, Signs } from "./frame";
import { Backdrop, LETTERHEAD_PAGE } from "./letter";

const RULE = { borderColor: BRAND.ink, borderWidth: 0.5 };
const s = StyleSheet.create({
  title: { ...POPPINS_BOLD, fontSize: SIZE.title, letterSpacing: 0.6, color: BRAND.purple, textAlign: "center", marginBottom: 12 }, // prettier-ignore
  table: { borderTopWidth: 0.5, borderLeftWidth: 0.5, borderColor: BRAND.ink, marginTop: 14 },
  row: { flexDirection: "row" },
  cell: { ...RULE, borderTopWidth: 0, borderLeftWidth: 0, paddingVertical: 2.5, paddingHorizontal: 4 },
  head: { ...POPPINS_BOLD, backgroundColor: BRAND.hair, color: BRAND.deep, textAlign: "center" },
  amount: { width: AMOUNT, textAlign: "right", ...FIGURES },
  net: { alignItems: "center", marginTop: 18 },
});

/** One side's cell pair: what it is (and how) and its amount; empty when that side has no row here. */
const Pair = ({ r, bold = false }: { r?: Partial<SlipRow>; bold?: boolean }) => (
  <>
    <View style={[s.cell, { flex: 1 }]}>
      <Text style={bold ? POPPINS_BOLD : undefined}>{r?.label ?? " "}</Text>
      {r?.note ? <Text style={f.small}>{r.note}</Text> : null}
    </View>
    <Text style={[s.cell, s.amount, bold ? FIGURES_BOLD : {}]}>{r?.value ?? ""}</Text>
  </>
);

export function renderSlipsPdf(slips: SlipLine[], images: { letterhead: Buffer | null; logo: Buffer | null }) {
  const unknown = slips.find((x) => !SLIP_TEMPLATES.includes(x.snapshot.template));
  if (unknown) throw new Error(`No renderer for template ${unknown.snapshot.template}`);
  const school = slips[0].snapshot.institution.name;
  return renderToBuffer(
    <Document title={slips.length === 1 ? "Payslip" : "Payslips"} author={school}>
      {slips.map((slip, n) => {
        const p = slipOf(slip);
        const rows = Math.max(p.earnings.length, p.deductions.length);
        return (
          <Page key={n} size="A4" style={[f.page, LETTERHEAD_PAGE]}>
            <Backdrop />
            <Head name={school} lines={[]} logo={images.logo} letterhead={images.letterhead} />
            <Text style={s.title}>{p.title}</Text>
            <View style={{ flexDirection: "row", gap: GUTTER }}>
              {[p.left, p.right].map((side, i) => (
                <View key={i} style={{ width: HALF }}>
                  {side.map(([k, v]) => (
                    <View key={k} style={f.row}>
                      <Field label={k} value={v} width={HALF} labelWidth={84} />
                    </View>
                  ))}
                </View>
              ))}
            </View>
            <View style={s.table}>
              <View style={s.row} wrap={false}>
                {["Earnings", "Amount", "Deductions", "Amount"].map((h, i) => (
                  <Text key={i} style={[s.cell, s.head, i % 2 ? { width: AMOUNT } : { flex: 1 }]}>
                    {h}
                  </Text>
                ))}
              </View>
              {Array.from({ length: rows }, (_, i) => (
                <View key={i} style={s.row} wrap={false}>
                  <Pair r={p.earnings[i]} />
                  <Pair r={p.deductions[i]} />
                </View>
              ))}
              <View style={s.row} wrap={false}>
                <Pair r={{ label: "Gross pay", value: p.gross }} bold />
                <Pair r={{ label: "Total deductions", value: p.totalDeductions }} bold />
              </View>
              <View style={s.row} wrap={false}>
                <Pair />
                <Pair r={{ label: "Net pay", value: p.net }} bold />
              </View>
            </View>
            <View style={s.net} wrap={false}>
              <Text
                style={[FIGURES_BOLD, { fontSize: SIZE.name, color: BRAND.deep, lineHeight: 1.6 }]}
              >{`Net pay  AED ${p.net}`}</Text>
              <Text style={{ fontSize: SIZE.prose }}>{p.words}</Text>
            </View>
            <View style={{ marginTop: 30 }}>
              <Signs left="Employer signature" right="Employee signature" />
            </View>
            <Text style={[f.small, { textAlign: "center", marginTop: 22 }]}>This is a system-generated payslip.</Text>
          </Page>
        );
      })}
    </Document>,
  );
}
