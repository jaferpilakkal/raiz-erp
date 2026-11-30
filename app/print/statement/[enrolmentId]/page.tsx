import { notFound } from "next/navigation";
import { TermStatementSheet } from "@/components/TermStatementSheet";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { termStatement } from "@/lib/db/statement";
import { signedUrl } from "@/lib/documents/read";
import type { Term } from "@/lib/fees/terms";
import { statementParams } from "@/lib/validators/statement";

export const metadata = { title: "Term statement" };

/** The page the print frame loads for the term statement: the sheet alone, no app shell. Same scope as the screen. */
export default async function PrintStatementPage({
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
  return (
    <main className="mx-auto w-full max-w-2xl bg-card p-8 print:max-w-none print:p-0">
      {/* the PDFs' page: A4 with their margins (docs/plans/doc-redesign.md §3), white even with background graphics on */}
      <style>{"@page { size: A4; margin: 14mm 18mm; } @media print { body { background: var(--card); } }"}</style>
      <TermStatementSheet s={s} logo={logo} printed={printed} />
    </main>
  );
}
