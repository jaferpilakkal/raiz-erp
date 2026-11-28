/* eslint-disable @next/next/no-img-element -- a private image through a 5-minute signed URL */
import type { TermStatement } from "@/lib/db/statement";
import { formatAed, formatDate } from "@/lib/format";

/** F4's term statement as printed: what one term owes. No number and no VAT: it is not a tax invoice. */
export function TermStatementSheet({ s, logo, printed }: { s: TermStatement; logo: string | null; printed: string }) {
  return (
    <article className="rounded-xl border bg-white p-6 text-sm print:border-0 print:p-0" data-testid="statement">
      <div className="mb-3 flex items-center gap-3">
        {logo && <img src={logo} alt="" className="h-11 w-11 object-contain" />}
        <div>
          <div className="text-base font-semibold text-brand-deep">{s.institution.name}</div>
          <div className="text-xs text-muted-foreground">Printed {formatDate(printed)}</div>
        </div>
      </div>
      <h2 className="my-3 text-center text-sm font-semibold tracking-wider text-primary">
        FEE STATEMENT · TERM {s.term}
      </h2>
      <dl className="grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1 sm:grid-cols-[6rem_1fr_6rem_1fr]">
        <dt className="text-muted-foreground">Student</dt>
        <dd className="font-medium">{s.student.name}</dd>
        <dt className="text-muted-foreground">Adm. no.</dt>
        <dd>{s.student.admissionNo}</dd>
        <dt className="text-muted-foreground">Grade</dt>
        <dd>{s.student.grade}</dd>
        <dt className="text-muted-foreground">Due from</dt>
        <dd>{formatDate(s.dueFrom)}</dd>
      </dl>
      <table className="mt-4 w-full" data-testid="statement-lines">
        <thead>
          <tr className="border-b-2 border-primary text-left">
            <th className="py-1">Particular</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {s.lines.map((l) => (
            <tr key={l.label} className="border-b">
              <td className="py-1">{l.label}</td>
              <td className="py-1 text-right">{l.value}</td>
            </tr>
          ))}
          <tr className="border-b font-semibold">
            <td className="py-1">Term {s.term} total</td>
            <td className="py-1 text-right">{formatAed(s.total)}</td>
          </tr>
          <tr className="border-b">
            <td className="py-1">Paid</td>
            <td className="py-1 text-right">{formatAed(s.paid)}</td>
          </tr>
          <tr className="font-semibold">
            <td className="py-1">Pending</td>
            <td className="py-1 text-right">{formatAed(s.pending)}</td>
          </tr>
        </tbody>
      </table>
      {s.institution.bank && <p className="mt-4 text-xs text-muted-foreground">Bank: {s.institution.bank}</p>}
    </article>
  );
}
