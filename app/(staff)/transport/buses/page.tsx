import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { NewBus } from "@/components/transport/buses";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { allInstitutions, busList } from "@/lib/db/transport/buses";

/** R5, Buses: those the chosen institution uses. A bus used by both is one record for both. */
export default async function BusesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, [
    "transport.manage",
  ]);
  if (!scope) notFound();
  const { all, one } = scope;
  const here = `/transport/buses?institution=${one.id}`;
  const rows = await busList(one.id);
  const adding = sp.dialog === "new";
  // "Used by" offers every institution: a shared bus may be added by either coordinator (gap 12)
  const institutions = adding ? await allInstitutions() : [];

  return (
    <Page template="list" className="grid gap-5">
      <div>
        <BooksHeader
          title="Buses"
          count={rows.length}
          all={all}
          one={one}
          actions={
            <Link href={`${here}&dialog=new`} scroll={false} prefetch={false} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Add bus
              <LinkPending />
            </Link>
          }
        />
        <Table
          label="Buses"
          testId="buses"
          rows={rows}
          rowId={(r) => r.id}
          empty={<EmptyState centered>No bus yet. Add the first one with “Add bus”.</EmptyState>}
          columns={[
            {
              key: "number",
              header: "Bus",
              cell: (r) => (
                <Link prefetch={false} href={`/transport/buses/${r.id}?institution=${one.id}`} className={ROW_LINK}>
                  {r.number}
                  <LinkPending />
                </Link>
              ),
            },
            {
              key: "plate",
              header: "Plate",
              phone: "line",
              cell: (r) => <span className="whitespace-nowrap">{r.plate}</span>,
            },
            { key: "driver", header: "Driver", cell: (r) => r.driver ?? <Empty /> },
            { key: "supervisor", header: "Supervisor", cell: (r) => r.supervisor ?? <Empty /> },
            { key: "routes", header: "Routes", cell: (r) => r.routes.join(", ") || <Empty /> },
            {
              key: "students",
              header: "Students",
              type: "numeric",
              // a bus that drives twice: the first trip's children, then the second's
              cell: ({ students: [first, second] }) =>
                second === undefined ? (
                  first
                ) : (
                  <span className="whitespace-nowrap">
                    <span aria-hidden="true">
                      {first} and {second}
                    </span>
                    <span className="sr-only">
                      First trip {first}, second trip {second}
                    </span>
                  </span>
                ),
            },
            { key: "seats", header: "Seats", type: "numeric", cell: (r) => r.seats },
          ]}
        />
      </div>
      {adding && <NewBus all={institutions} chosen={one.id} closeHref={here} />}
    </Page>
  );
}
