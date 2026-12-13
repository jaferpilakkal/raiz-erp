import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/ui/money";
import type { Side } from "@/lib/books/forms";

const One = ({ title, rows }: { title: string; rows: Side[] }) => (
  <div className="grid content-start gap-2">
    <h3 className="text-sm font-semibold">{title}</h3>
    {rows.length ? (
      <ul className="grid gap-1">
        {rows.map((r) => (
          <li key={r.name} className="flex justify-between gap-4 text-sm">
            <span className="min-w-0 break-words">{r.name}</span>
            <Money value={r.fils} bare fils />
          </li>
        ))}
      </ul>
    ) : (
      <EmptyState>Shown once the form is filled in.</EmptyState>
    )}
  </div>
);

/** The two sides of an entry: before it is saved (A2) and in the books (A3). */
export const Sides = ({ to, from, label = "Both sides" }: { to: Side[]; from: Side[]; label?: string }) => (
  <div
    role="group"
    aria-label={label}
    className="grid w-full gap-6 rounded-lg bg-muted p-4 sm:grid-cols-2"
    data-testid="sides"
  >
    <One title="Where it went" rows={to} />
    <One title="Where it came from" rows={from} />
  </div>
);
