import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { RouteFields, TRIP } from "@/components/transport/RouteFields";
import { RouteReason } from "@/components/transport/RouteReason";
import { RouteRemove } from "@/components/transport/RouteRemove";
import { buttonVariants } from "@/components/ui/button";
import { OpenRecord, BesideRecord } from "@/components/ui/open-record";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { ROW_LINK, Table } from "@/components/ui/table";
import { addRouteAction, saveRouteAction } from "@/lib/actions/bus-routes";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { fullTripsFor, routeChoices, routeList } from "@/lib/db/transport/routes";
import { routeStamp } from "@/lib/workflows/transport/routes";

/** R7, Routes: an institution's routes, the record of one under the list. */
export default async function RoutesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const chosen = typeof sp.institution === "string" ? sp.institution : undefined;
  const scope = await hrScope(user, chosen, ["transport.manage"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const here = `/transport/routes?institution=${one.id}`;
  const rows = await routeList(one.id);
  const route = rows.find((r) => r.id === sp.open);
  const adding = sp.dialog === "new";
  const areaIds = route?.areas.map((a) => a.id) ?? [];
  const [choices, addChoices] = await Promise.all([
    route ? routeChoices(one.id, areaIds) : null,
    adding ? routeChoices(one.id) : null,
  ]);
  const full =
    route && choices
      ? await fullTripsFor(
          route,
          choices.buses.map((b) => b.id),
        )
      : [];

  return (
    <Page template="list" className="grid gap-5">
      <BesideRecord>
        <div>
          <BooksHeader
            title="Routes"
            count={rows.length}
            all={all}
            one={one}
            actions={
              <Link href={`${here}&dialog=new`} scroll={false} prefetch={false} className={buttonVariants()}>
                <Plus aria-hidden="true" />
                Add route
                <LinkPending />
              </Link>
            }
          />
          <Table
            label="Routes"
            testId="routes"
            rows={rows}
            rowId={(r) => r.id}
            rowCurrent={(r) => r.id === route?.id}
            empty={<EmptyState centered>No route yet.</EmptyState>}
            columns={[
              {
                key: "name",
                header: "Route",
                cell: (r) => (
                  <Link prefetch={false} href={`${here}&open=${r.id}#route`} className={ROW_LINK}>
                    {r.name}
                    <LinkPending />
                  </Link>
                ),
              },
              {
                key: "bus",
                header: "Bus",
                phone: "line",
                cell: (r) => <span className="whitespace-nowrap">{r.busNumber}</span>,
              },
              { key: "areas", header: "Areas", phone: "line", cell: (r) => r.areas.map((a) => a.name).join(", ") },
              { key: "students", header: "Students", type: "numeric", cell: (r) => r.students },
            ]}
          />
        </div>
      </BesideRecord>
      {route && choices && (
        <OpenRecord
          key={route.id}
          id="route"
          back={{ href: here, label: "Routes" }}
          className="max-w-3xl"
          testId="route-record"
        >
          <LockSection
            title={route.name}
            onUnlock={unlockAction.bind(null, "bus_route", "route", route.id)}
            onSave={saveRouteAction.bind(null, route.id)}
            view={
              <DescriptionList
                columns={2}
                items={[
                  {
                    label: "Bus",
                    value: `${route.busNumber}, ${choices.buses.find((b) => b.id === route.busId)?.plate}`,
                  },
                  { label: "Areas", value: route.areas.map((a) => a.name).join(", ") },
                  { label: "Trip", value: TRIP[route.trip] },
                ]}
              />
            }
            fields={
              <>
                <input type="hidden" name="seen" value={routeStamp(route, areaIds)} />
                <RouteFields choices={choices} route={route} />
                <RouteReason full={full} />
              </>
            }
          />
          <RouteRemove id={route.id} name={route.name} backHref={here} />
        </OpenRecord>
      )}
      {addChoices && (
        <Dialog title="Add route" closeHref={here} closeButton={false}>
          <DialogForm action={addRouteAction.bind(null, one.id)} submit="Save route" closeHref={here}>
            <RouteFields choices={addChoices} />
          </DialogForm>
        </Dialog>
      )}
    </Page>
  );
}
