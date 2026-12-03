/* eslint-disable @next/next/no-img-element -- a private image through a 5-minute signed URL */
import type { TermStatement } from "@/lib/db/statement";
import { formatAed, formatDate } from "@/lib/format";

const row = "border-b border-border";
const cell = "px-0 py-1"; // the app's table cells are inset; the printed sheet's line up with its facts

/**
 * F4's term statement as printed: what one term owes. No number and no VAT: it is not a tax invoice. Drawn in the
 * PDFs' frame (lib/documents/pdf/frame.tsx): the head, the title, the facts in quarters, a ruled table under "AED".
 */
export function TermStatementSheet({ s, logo, printed }: { s: TermStatement; logo: string | null; printed: string }) {
  const facts: [string, string][] = [
    ["Student", s.student.name],
    ["Adm. no.", s.student.admissionNo],
    ["Grade", s.student.grade],
    ["Due from", formatDate(s.dueFrom)],
  ];
  const title = `FEE STATEMENT · TERM ${s.term}`; // design-scale: allow, the paper prints this dot
  return (
    <article
      data-density="comfortable"
      className="rounded-lg border bg-white p-6 text-sm print:rounded-none print:border-0 print:p-0"
      data-testid="statement"
    >
      <div className="mb-4 flex items-end justify-between gap-4 border-b-2 border-primary pb-2">
        <div>
          <div className="text-base font-semibold text-brand-deep">{s.institution.name}</div>
          <div className="text-xs text-muted-foreground">Printed {formatDate(printed)}</div>
        </div>
        {logo && <img src={logo} alt="" className="h-11 max-w-44 object-contain object-right" />}
      </div>
      <h2 className="mb-3 text-lg font-semibold tracking-wide text-primary">{title}</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <table className="mt-4 w-full" data-testid="statement-lines">
        <thead>
          <tr className={`${row} text-left text-xs text-muted-foreground`}>
            <th className={`${cell} bg-transparent font-normal`}>Particular</th>
            <th className={`${cell} bg-transparent text-right font-normal`}>AED</th>
          </tr>
        </thead>
        <tbody>
          {s.lines.map((l, i) => (
            <tr key={i} className={row}>
              <td className={cell}>{l.label}</td>
              <td className={`${cell} text-right tabular-nums`}>{l.value}</td>
            </tr>
          ))}
          <tr className={`${row} border-t border-t-foreground font-semibold text-brand-deep`}>
            <td className={cell}>Term {s.term} total</td>
            <td className={`${cell} text-right tabular-nums`}>{formatAed(s.total)}</td>
          </tr>
          <tr className={row}>
            <td className={cell}>Paid</td>
            <td className={`${cell} text-right tabular-nums`}>{formatAed(s.paid)}</td>
          </tr>
          <tr className={`${row} font-semibold`}>
            <td className={cell}>Pending</td>
            <td className={`${cell} text-right tabular-nums`}>{formatAed(s.pending)}</td>
          </tr>
        </tbody>
      </table>
      {s.institution.bank && <p className="mt-6 text-xs text-muted-foreground">Bank: {s.institution.bank}</p>}
    </article>
  );
}
