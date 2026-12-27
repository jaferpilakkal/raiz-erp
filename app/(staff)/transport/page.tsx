import { BusFront, Inbox, MapPinOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Figures } from "@/components/ui/figures";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { busList } from "@/lib/db/transport/buses";
import { transportOpen } from "@/lib/db/transport/needs";
import { formatDay } from "@/lib/format";

/** R1, Transportation's first page: what waits, and how full each bus is, on the day the other pages show (gap 4). */
export default async function TransportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, ["transport.manage"]); // prettier-ignore
  if (!scope) notFound();
  const { all, one } = scope;
  const [d, buses] = await Promise.all([transportOpen(one.id), busList(one.id)]);
  const trips = buses.flatMap((b) =>
    b.students.map((taken, i) => ({
      id: `${b.id}:${i}`,
      busId: b.id,
      name: i ? `${b.number}, second trip` : b.number,
      taken,
      seats: b.seats,
    })),
  );

  const figure = (label: string, icon: LucideIcon, value: number, path: string, waits = false) => (
    <Figure
      icon={icon}
      tone={waits && value > 0 ? "warning" : "neutral"}
      label={label}
      value={
        <Link
          prefetch={false}
          href={`/transport/${path}${path.includes("?") ? "&" : "?"}institution=${one.id}`}
          aria-label={`${label}: ${value}`}
          className="underline-offset-4 hover:underline"
        >
          {value}
        </Link>
      }
    />
  );

  return (
    <Page template="dashboard">
      <BooksHeader title="Dashboard" breadcrumb="Transportation" note={formatDay(today())} all={all} one={one} />
      <div className="grid gap-8 max-md:gap-6">
        <Figures testId="transport-figures">
          {figure("Students with transport", BusFront, d.students, "students")}
          {figure("Not assigned", MapPinOff, d.unassigned, "students?tab=unassigned", true)}
          {figure("Requests to answer", Inbox, d.waiting, "requests", true)}
        </Figures>
        <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
          <Section title="Needs action">
            <Table
              label="Needs action"
              testId="needs-action"
              phone="list"
              rows={d.needs}
              rowId={(n) => n.key}
              empty={<EmptyState>Nothing waits for you.</EmptyState>}
              columns={[
                {
                  key: "what",
                  header: "What",
                  cell: (n) => (
                    <>
                      <strong>{n.title}</strong>
                      {n.note && <span className="block text-muted-foreground">{n.note}</span>}
                    </>
                  ),
                },
                {
                  key: "link",
                  header: "",
                  type: "actions",
                  cell: (n) => (
                    <Link prefetch={false} href={n.href} className={ROW_LINK} aria-label={`Open: ${n.title}`}>
                      Open
                      <LinkPending />
                    </Link>
                  ),
                },
              ]}
            />
          </Section>
          <Section title="Seats">
            <Table
              label="Seats"
              testId="seats"
              rows={trips}
              rowId={(t) => t.id}
              empty={<EmptyState>No bus yet. Add one under Buses.</EmptyState>}
              columns={[
                {
                  key: "bus",
                  header: "Bus",
                  cell: (t) => (
                    <Link
                      prefetch={false}
                      href={`/transport/buses/${t.busId}?institution=${one.id}`}
                      className={ROW_LINK}
                    >
                      {t.name}
                    </Link>
                  ),
                },
                { key: "students", header: "Students", phone: "tile", type: "numeric", cell: (t) => t.taken },
                { key: "seats", header: "Seats", phone: "tile", type: "numeric", cell: (t) => t.seats },
                {
                  key: "status",
                  header: "Status",
                  type: "status",
                  cell: (t) =>
                    t.taken >= t.seats ? <Badge role="warning">Full</Badge> : <Badge role="success">Has room</Badge>,
                },
              ]}
            />
          </Section>
        </div>
      </div>
    </Page>
  );
}
