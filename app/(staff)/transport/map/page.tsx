import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { LiveRefresh } from "@/components/transport/LiveRefresh";
import { MapView, type Mark } from "@/components/transport/Map";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { ROW_LINK, Table } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { liveMap } from "@/lib/db/transport/positions";
import { formatClock, formatDateTime, formatDay } from "@/lib/format";
import { phoneState, tripAt } from "@/lib/transport/positions";

/** R10, the live map: every bus the chosen institution uses, where its phone last said it was. */
export default async function LiveMapPage({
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
  const { school, buses } = await liveMap(one.id);
  const now = new Date();
  const day = today(now);
  const clock = formatClock(now);
  const marks: Mark[] = [
    ...(school ? [{ ...school, label: "School" }] : []),
    ...buses.flatMap((b) => (b.last ? [{ lat: b.last.lat, lng: b.last.lng, label: b.number }] : [])),
  ];

  return (
    <Page template="list" className="grid gap-5">
      <LiveRefresh />
      <div>
        <BooksHeader title="Live map" all={all} one={one} note={`${formatDay(day)}, ${clock}`} />
        <div className="grid gap-4">
          {/* another institution is another map, framed anew */}
          <MapView key={one.id} label="Map with the bus positions" height={380} marks={marks} named keepView />
          <Table
            label="Buses"
            testId="live-buses"
            rows={buses}
            rowId={(r) => r.id}
            empty={<EmptyState centered>No bus yet. Add the first one under Buses.</EmptyState>}
            columns={[
              {
                key: "number",
                header: "Bus",
                cell: (r) => (
                  <Link prefetch={false} href={`/transport/buses/${r.id}?institution=${one.id}`} className={ROW_LINK}>
                    <span className="whitespace-nowrap">{r.number}</span>
                    <LinkPending />
                  </Link>
                ),
              },
              { key: "driver", header: "Driver", phone: "line", cell: (r) => r.driver ?? <Empty /> },
              {
                key: "last",
                header: "Last position",
                cell: (r) =>
                  r.last ? (
                    <span className="whitespace-nowrap">
                      {today(r.last.at) === day ? formatClock(r.last.at) : formatDateTime(r.last.at)}
                    </span>
                  ) : (
                    <Empty />
                  ),
              },
              { key: "trip", header: "Trip", cell: (r) => tripAt(r, clock) ?? <Empty /> },
              {
                key: "phone",
                header: "Phone",
                type: "status",
                cell: (r) => {
                  const phone = phoneState(r.registered, r.last?.at ?? null, now, "Sending");
                  const role = phone.heard ? "success" : r.registered ? "danger" : "neutral";
                  return <Badge role={role}>{phone.text}</Badge>;
                },
              },
            ]}
          />
        </div>
      </div>
      <Section title="How tracking works">
        <ul className="ml-4 list-disc space-y-1 text-sm">
          <li>An Android phone in the bus runs the free app Traccar Client and stays on the charger.</li>
          <li>
            Raiz accepts positions only from phones registered to a bus. A bus used by both institutions has one phone.
          </li>
          <li>Positions are kept for 30 days.</li>
          <li>The school provides the phones and a data SIM for each bus.</li>
        </ul>
      </Section>
    </Page>
  );
}
