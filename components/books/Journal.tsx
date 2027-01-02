import { Money } from "@/components/ui/money";
import type { JournalRow } from "@/lib/books/forms";

const Amount = ({ fils }: { fils: number | null }) => (
  <td className="py-2 pl-4 text-right whitespace-nowrap">{fils !== null && <Money value={fils} bare fils />}</td>
);

/** An entry as a journal entry, with debit and credit: before it is saved (A2) and in the books (A3). */
export function Journal({ rows }: { rows: JournalRow[] }) {
  const total = (side: "debit" | "credit") => rows.reduce((sum, r) => sum + (r[side] ?? 0), 0);
  return (
    <div className="grid w-full content-start gap-2 rounded-lg border p-4 text-sm" data-testid="journal">
      <h3 className="font-semibold">Journal entry</h3>
      <table className="w-full" aria-label="Journal entry">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="w-full py-2 text-left font-normal">Account</th>
            <th className="py-2 pl-4 text-right font-normal">Debit</th>
            <th className="py-2 pl-4 text-right font-normal">Credit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.account} ${r.debit === null ? "credit" : "debit"}`}>
              <td className="min-w-0 py-2 break-words">{r.account}</td>
              <Amount fils={r.debit} />
              <Amount fils={r.credit} />
            </tr>
          ))}
        </tbody>
        {rows.length > 0 && (
          <tfoot className="border-t font-semibold">
            <tr>
              <td className="py-2">Total</td>
              <Amount fils={total("debit")} />
              <Amount fils={total("credit")} />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
