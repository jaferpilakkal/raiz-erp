import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { TermStatementSheet } from "@/components/TermStatementSheet";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { termStatement } from "@/lib/db/statement";
import { signedUrl } from "@/lib/documents/read";
import type { Term } from "@/lib/fees/terms";
import { statementParams } from "@/lib/validators/statement";

export const metadata = { title: "Term statement" };

/** Fee collection › Term statement (F4): what one term owes, to print. 404 for a bad term or outside the user's scope. */
export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<{ term?: string | string[] }>;
}) {
  const [{ enrolmentId }, { term }] = await Promise.all([params, searchParams]);
  const p = statementParams.safeParse({ id: enrolmentId, term });
  if (!p.success) notFound();
  const user = await requireUser();
  const printed = today();
  const s = await termStatement(user, p.data.id, p.data.term as Term, printed);
  if (!s) notFound();
  const logo = await signedUrl("institution-assets", s.institution.logoPath);
  const base = `/fee-collection/${p.data.id}/statement`;

  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Fee collection</p>
          <h1 className="text-2xl font-semibold sm:text-[1.625rem]">Term statement</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/fee-collection/${p.data.id}`} className={buttonVariants({ variant: "outline" })}>
            Back to fees
          </Link>
          <PrintButton
            href={`/print/statement/${p.data.id}?term=${p.data.term}`}
            label="Print"
            className={buttonVariants()}
          />
        </div>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Terms">
        {[1, 2, 3].map((n) =>
          n === p.data.term ? (
            <span key={n} className="rounded-lg border bg-card px-3 py-1.5 font-medium" aria-current="page">
              Term {n}
            </span>
          ) : (
            <Link key={n} href={`${base}?term=${n}`} className="rounded-lg border px-3 py-1.5 hover:bg-muted">
              Term {n}
            </Link>
          ),
        )}
      </nav>
      <div className="max-w-2xl">
        <TermStatementSheet s={s} logo={logo} printed={printed} />
      </div>
    </section>
  );
}
