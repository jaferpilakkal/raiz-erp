import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { Sheets } from "@/components/books/Sheets";
import { Tasks } from "@/components/books/Tasks";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { firstDay, reportScope } from "@/lib/db/books/scope";
import { parseSheetQuery } from "@/lib/validators/books";

/** A1: the sheet of a day, month, quarter, term or year, what stands behind it, and what waits for the accountant. */
export default async function AccountsDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await reportScope(user, typeof q.institution === "string" ? q.institution : undefined);
  if (!scope) notFound();
  const { all, one, together } = scope;
  const of = scope.of.filter((i) => i.goLive <= today());
  const asked = parseSheetQuery(q);
  const keep: Record<string, string> = { by: asked.by, ...(asked.on && { on: asked.on }) };
  const header = { title: "Accounts dashboard", all, one, together, keep };
  if (!of.length)
    return (
      <Page template="dashboard">
        <BooksHeader {...header} />
        <EmptyState>
          {scope.of.length ? (
            <>
              Accounts starts here on <DateText value={firstDay(scope.of)} />.
            </>
          ) : (
            "Accounts not started"
          )}
        </EmptyState>
      </Page>
    );

  return (
    <Page template="dashboard">
      <BooksHeader
        {...header}
        actions={
          <Link
            href={`/accounts/add${together ? "" : `?${new URLSearchParams({ institution: one.id })}`}`}
            className={buttonVariants()}
          >
            Add
          </Link>
        }
      />
      <div className="grid gap-8 max-md:gap-6">
        {together ? (
          <>
            <Tasks of={of} named />
            <Section title="Daily sheet">
              <EmptyState>Choose one institution</EmptyState>
            </Section>
          </>
        ) : (
          <Sheets of={of[0]!} user={user} asked={asked} />
        )}
      </div>
    </Page>
  );
}
