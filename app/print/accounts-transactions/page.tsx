import { notFound } from "next/navigation";
import { Paper, PaperTransactions } from "../accounts-paper";
import { requireUser } from "@/lib/auth";
import { signedUrl } from "@/lib/documents/read";
import { parseSheetQuery } from "@/lib/validators/books";
import { printTransactions } from "@/lib/workflows/books/print";

export const metadata = { title: "Transactions" };

/** Print beside the filter on the Accounts dashboard: a day's transactions as they are shown there, and nothing else. */
export default async function PrintTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, q] = await Promise.all([requireUser(), searchParams]);
  const { on = "", show } = parseSheetQuery(q);
  const p = await printTransactions(user, { institutionId: String(q.institution), day: on, show });
  if (!p) notFound();
  return (
    <Paper
      logo={await signedUrl("institution-assets", p.of.logoPath)}
      institution={p.of.name}
      title={p.title}
      closed={p.closed}
    >
      <PaperTransactions list={p.list} />
    </Paper>
  );
}
