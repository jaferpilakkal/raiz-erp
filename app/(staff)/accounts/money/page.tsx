import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { accountMark } from "@/components/ui/marks";
import { Money } from "@/components/ui/money";
import { Page } from "@/components/ui/page";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { moneyAccounts } from "@/lib/db/books/owed";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { formatDate } from "@/lib/format";

/** A7, Money accounts: where the money is, at go-live and today. An account opens its book. */
export default async function MoneyAccountsPage({ searchParams }: { searchParams: Promise<{ institution?: string }> }) {
  const user = await requireUser();
  const scope = await booksScope(user, (await searchParams).institution);
  if (!scope) notFound();
  const { one } = scope;
  const rows = one.goLive ? await moneyAccounts(db(), one.id, today()) : [];
  const total = (k: "start" | "now") => <Money value={rows.reduce((sum, r) => sum + r[k], 0)} bare fils />;

  return (
    <Page template="list">
      <BooksHeader
        title="Money accounts"
        {...scope}
        actions={
          one.goLive && (
            <Link
              href={`/accounts/add?${new URLSearchParams({ institution: one.id, form: "transfer" })}`}
              className={buttonVariants()}
            >
              Transfer
            </Link>
          )
        }
      />
      {one.goLive === null ? (
        <EmptyState>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</EmptyState>
      ) : (
        <Table
          label="Money accounts"
          testId="money-accounts"
          phone="list"
          rows={rows}
          rowId={(r) => r.id}
          mark={(r) => accountMark(r.type)}
          columns={[
            {
              key: "name",
              header: "Account",
              phone: "title",
              cell: (r) => (
                <>
                  <Link
                    href={`/accounts/money/book?${new URLSearchParams({ institution: one.id, of: r.id })}`}
                    className={ROW_LINK}
                  >
                    {r.name}
                  </Link>
                  {r.holder && <span className="block text-xs text-muted-foreground">Held by {r.holder}</span>}
                </>
              ),
            },
            {
              key: "start",
              header: `At go-live, ${formatDate(one.goLive)}`,
              phone: "hidden", // Setup says it, and the account's own book
              type: "fils",
              cell: (r) => r.start,
            },
            { key: "now", header: "Balance today", phone: "end", type: "fils", cell: (r) => r.now },
          ]}
          totals={{ name: "Total", start: total("start"), now: total("now") }}
          empty={null}
        />
      )}
    </Page>
  );
}
