import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { TermStatementSheet } from "@/components/TermStatementSheet";
import { buttonVariants } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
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
    <Page template="record" className="grid gap-5">
      <PageHeader
        title="Term statement"
        breadcrumb={[
          { label: "Fee accounts", href: "/fee-collection" },
          { label: s.student.name, href: `/fee-collection/${p.data.id}` },
          { label: "Term statement" },
        ]}
        actions={
          <>
            <Link href={`/fee-collection/${p.data.id}`} className={buttonVariants({ variant: "secondary" })}>
              Back to fees
            </Link>
            <PrintButton href={`/print/statement/${p.data.id}?term=${p.data.term}`} label="Print" />
          </>
        }
      />
      <Tabs
        label="Terms"
        items={[1, 2, 3].map((n) => ({ href: `${base}?term=${n}`, label: `Term ${n}`, current: n === p.data.term }))}
      />
      <div className="max-w-2xl">
        <TermStatementSheet s={s} logo={logo} printed={printed} />
      </div>
    </Page>
  );
}
