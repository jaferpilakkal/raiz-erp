import { PAIRS } from "@/components/ui/figures";
import { Money } from "@/components/ui/money";
import { Section } from "@/components/ui/section";
import type { Cols } from "@/lib/books/sheet";
import type { balances } from "@/lib/db/books/sheet";

/** What the closing balance of each column is made of. */
export function Balances({ closing, of }: { closing: Cols; of: Awaited<ReturnType<typeof balances>> }) {
  return (
    <Section title="Account balances" testId="balances">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-3">
        {(
          [
            ["Cash", of.cash],
            ["Bank", of.bank],
            ["Pending settlement", of.pending],
          ] as const
        ).map(([name, parts], n) => (
          <div key={name} data-testid="balance" className="grid content-start gap-2">
            <div className="flex justify-between gap-3 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-brand-deep">
              <h3>{name}</h3>
              <Money value={closing[n]} bare fils />
            </div>
            <dl className={`${PAIRS} px-3`}>
              {parts
                .filter((p, i) => p.fils || !i || parts === of.pending)
                .map((p) => (
                  <div key={p.label} className="contents">
                    <dt>{p.label}</dt>
                    <dd>
                      <Money value={p.fils} bare fils />
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </div>
    </Section>
  );
}
