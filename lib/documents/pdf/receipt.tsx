// The receipt (TAX INVOICE) as an A4 PDF (plan M12, wireframe F4), on the documents' frame (frame.tsx). Text nodes
// only (standards §1.4); every value comes from the stored snapshot. `copy` marks every print after the first and
// `cancelled` a cancelled receipt (requirements P2.11: drawn, never stored).
import { Document, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { ReceiptSnapshot } from "../receipt";
import {
  AMOUNT,
  f,
  Facts,
  Foot,
  GUTTER,
  Head,
  HALF,
  Heads,
  Line,
  Marks,
  MoneyBox,
  Sec,
  Signs,
  TitleRow,
  Watermark,
} from "./frame";

type Cancelled = { creditNoteNo: string } | null;
const PAY = { date: 70, no: 110 }; // the payments table's date and number columns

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
  const st = snap.student;
  const bank = [
    [i.bank.name, i.bank.accountName].filter(Boolean).join(" · "),
    [i.bank.accountNo && `Account ${i.bank.accountNo}`, i.bank.iban && `IBAN ${i.bank.iban}`]
      .filter(Boolean)
      .join(" · "),
  ].filter(Boolean);
  const facts: [string, string][] = [
    ["Student", st.name],
    ["Adm. no.", st.admissionNo],
    ["Parent", st.parent],
    ["Grade", st.grade],
    ["Academic year", st.year],
    ...(snap.received ? [["Received", snap.received] as [string, string]] : []),
  ];
  return (
    <Document title={`Tax invoice ${snap.invoiceNo}`} author={i.name}>
      <Page size="A4" style={f.page}>
        <Head name={i.name} lines={[i.address, i.phone, i.trn && `TRN ${i.trn}`]} logo={logo} />
        <TitleRow
          title={snap.title}
          meta={[
            ["Invoice no.", snap.invoiceNo],
            ["Date", snap.date],
          ]}
          marks={<Marks copy={copy} cancelled={cancelled ? cancelled.creditNoteNo : null} />}
        />
        <Facts items={facts} />

        {snap.terms.map((t) => (
          <View key={t.n}>
            <Sec title={t.heading} />
            <Heads
              cols={[
                ["Particular", undefined],
                ["AED", AMOUNT],
              ]}
            />
            {t.lines.map((l) => (
              <Line key={l.label} label={l.label} note={l.note} value={l.value} />
            ))}
            <Line label={`Term ${t.n} total`} value={t.total} total />

            <Text style={f.caption} minPresenceAhead={30}>
              Payments for Term {t.n}
            </Text>
            <Heads
              cols={[
                ["Date", PAY.date],
                ["Invoice no.", PAY.no],
                ["Mode", undefined],
                ["AED", AMOUNT],
              ]}
            />
            {t.payments.map((p, k) => {
              const own = k === t.payments.length - 1; // this payment, last (F4 sets it in bold)
              return (
                <View key={k} style={f.row} wrap={false}>
                  <Text style={[{ width: PAY.date }, own ? f.bold : {}]}>{p.date}</Text>
                  <Text style={[{ width: PAY.no }, own ? f.bold : {}]}>{p.no}</Text>
                  <Text style={f.value}>{p.mode}</Text>
                  <Text style={own ? [f.amount, f.boldFigures] : f.amount}>{p.amount}</Text>
                </View>
              );
            })}
            <Line label="Total paid" value={t.totalPaid} total />
            <Line label={`Pending for Term ${t.n}`} value={t.pending} />
          </View>
        ))}

        <View style={{ flexDirection: "row", gap: GUTTER, marginTop: 6 }} wrap={false}>
          <View style={{ width: HALF, paddingTop: 22 }}>
            <Text>{snap.words}</Text>
            <Text>{snap.paidBy}</Text>
            <Text style={[f.small, { marginTop: 6 }]}>
              Year: {snap.year.total} · paid {snap.year.paid}
              {snap.year.next ? ` · ${snap.year.next}` : ""}
            </Text>
          </View>
          <MoneyBox
            title="This payment"
            rows={[
              ["Amount before VAT", snap.vat.before],
              ["VAT 5%", snap.vat.vat],
            ]}
            total={["Total paid", snap.vat.total]}
          />
        </View>

        <Signs
          left={bank.length ? <Text style={f.small}>{`Bank: ${bank.join("\n")}`}</Text> : null}
          right="Signature · Accounts Dept."
        />
        <Watermark copy={copy} cancelled={!!cancelled} />
        <Foot id={`Tax invoice ${snap.invoiceNo}`} copy={copy} cancelled={cancelled ? cancelled.creditNoteNo : null} />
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
