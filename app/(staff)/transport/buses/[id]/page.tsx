import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { LockSection } from "@/components/LockSection";
import { PrintButton } from "@/components/PrintButton";
import { BusFields, CrewFields, TripFields } from "@/components/transport/buses";
import { PhoneCode } from "@/components/transport/PhoneCode";
import { RemoveBus } from "@/components/transport/RemoveBus";
import { TripList } from "@/components/transport/TripList";
import { Badge } from "@/components/ui/badge";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ROW_LINK } from "@/components/ui/table";
import { saveBusAction, saveCrewAction, saveTripTimesAction } from "@/lib/actions/transport";
import { unlockAction } from "@/lib/actions/unlock";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { allInstitutions, busRecord, removedBusOf, type BusRecord, type CrewRole } from "@/lib/db/transport/buses";
import { busTrips } from "@/lib/db/transport/bus-list";
import { lastPosition } from "@/lib/db/transport/positions";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { formatDate, formatPhone } from "@/lib/format";
import { phoneState } from "@/lib/transport/positions";
import { busStamp, crewStamp, timesStamp } from "@/lib/workflows/transport/buses";

const file = (kind: string, id: string, name: string | null) =>
  name ? (
    <a href={`/api/transport-files/${kind}/${id}`} target="_blank" rel="noreferrer" className={`${ROW_LINK} break-all`}>
      {name}
    </a>
  ) : (
    <Empty />
  );

/** "06:15:00" → "6:15". */
const clock = (t: string) => t.slice(0, 5).replace(/^0/, "");
const trip = (from: string | null, to: string | null) => (from && to ? `${clock(from)} to ${clock(to)}` : <Empty />);

function CrewSection({ b, role, title }: { b: BusRecord; role: CrewRole; title: string }) {
  const { now, earlier } = b[role];
  if (!now) return null; // every bus is added with both
  const c = now.crew;
  return (
    <LockSection
      title={title}
      onUnlock={unlockAction.bind(null, "bus", role, b.id)}
      onSave={saveCrewAction.bind(null, b.id, role)}
      view={
        <DescriptionList
          inline
          items={[
            { label: "Name", value: c.fullName },
            { label: "Mobile", value: formatPhone(c.mobile) },
            ...(role === "driver"
              ? [
                  { label: "Licence", value: file("licence", c.id, c.licenceName) },
                  { label: "Emirates ID", value: file("emirates-id", c.id, c.emiratesIdName) },
                ]
              : [{ label: "Photo", value: file("photo", c.id, c.photoName) }]),
            ...(earlier.length
              ? [
                  {
                    label: "Earlier",
                    value: (
                      <ul>
                        {earlier.map((t) => (
                          <li key={t.turnId}>
                            {t.crew.fullName}, until {formatDate(t.untilDay!)}
                          </li>
                        ))}
                      </ul>
                    ),
                  },
                ]
              : []),
          ]}
        />
      }
      // another save brings a new form, not the old one's typed values
      key={crewStamp(now.turnId, c)}
      fields={<CrewFields role={role} crew={c} seen={crewStamp(now.turnId, c)} />}
    />
  );
}

/** R6, a bus: who drives and supervises it, its papers, its trip times and its lists, each behind its switch. */
export default async function BusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { institution } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const list = `/transport/buses${typeof institution === "string" ? `?institution=${encodeURIComponent(institution)}` : ""}`;
  const mine = await busInstitutionFor(user, id);
  const b = mine ? await busRecord(id) : null;
  if (!b) {
    if (await removedBusOf(user, id)) redirect(list);
    notFound();
  }
  const institutionIds = b.institutions.map((i) => i.id);
  const [all, trips, last] = await Promise.all([allInstitutions(), busTrips(id), lastPosition(id)]);
  const phone = phoneState(b.registered, last?.at ?? null, new Date());

  return (
    <Page template="record" className="grid gap-5">
      <PageHeader
        title={b.number}
        breadcrumb={[{ label: "Buses", href: list }, { label: b.number }]}
        meta={
          <MetaList>
            {b.plate}
            {b.students.length === 1
              ? `${b.students[0]} of ${b.seats} seats`
              : b.students.map((n, i) => `${i ? "Second" : "First"} trip ${n} of ${b.seats} seats`)}
            {b.institutions.map((i) => (
              <InstitutionName key={i.id} name={i.name} />
            ))}
          </MetaList>
        }
        actions={
          <>
            <PrintButton href={`/print/bus-list/${b.id}`} label="Print list" />
            <RemoveBus id={b.id} number={b.number} backHref={list} />
          </>
        }
      />
      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <CrewSection b={b} role="driver" title="Driver" />
          <CrewSection b={b} role="supervisor" title="Supervisor" />
        </div>
        <div className="grid min-w-0 gap-6">
          <LockSection
            key={busStamp(b, institutionIds)}
            title="Bus"
            onUnlock={unlockAction.bind(null, "bus", "bus", b.id)}
            onSave={saveBusAction.bind(null, b.id)}
            view={
              <DescriptionList
                inline
                items={[
                  { label: "Number", value: b.number },
                  { label: "Plate", value: b.plate },
                  { label: "Seats", value: b.seats },
                  { label: "Used by", value: b.institutions.map((i) => i.name).join(", ") },
                  { label: "Mulkiyah", value: file("mulkiyah", b.id, b.mulkiyahName) },
                  {
                    label: "Photos",
                    value:
                      b.photo1Name || b.photo2Name ? (
                        <span className="flex flex-wrap gap-x-3">
                          {b.photo1Name && file("photo1", b.id, b.photo1Name)}
                          {b.photo2Name && file("photo2", b.id, b.photo2Name)}
                        </span>
                      ) : (
                        <Empty />
                      ),
                  },
                ]}
              />
            }
            fields={<BusFields b={b} all={all} seen={busStamp(b, institutionIds)} />}
          />
          <LockSection
            key={timesStamp(b)}
            title="Trip times"
            onUnlock={unlockAction.bind(null, "bus", "trip_times", b.id)}
            onSave={saveTripTimesAction.bind(null, b.id)}
            view={
              <div className="grid gap-3">
                <DescriptionList
                  inline
                  items={[
                    { label: "Morning", value: trip(b.morningFrom, b.morningTo) },
                    { label: "Afternoon", value: trip(b.afternoonFrom, b.afternoonTo) },
                    {
                      label: "Tracking phone",
                      value: (
                        <Badge role={phone.heard ? "success" : b.registered ? "danger" : "neutral"}>{phone.text}</Badge>
                      ),
                    },
                  ]}
                />
                <p className="text-xs text-muted-foreground">Parents see the bus only at these times.</p>
              </div>
            }
            fields={
              <>
                <TripFields b={b} seen={timesStamp(b)} />
                <PhoneCode busId={b.id} registered={b.registered} />
              </>
            }
          />
        </div>
      </div>
      {trips.map((t) => (
        <TripList
          key={t.trip}
          busId={b.id}
          t={t}
          trips={trips.length}
          shared={b.institutions.length > 1}
          opens={(institutionId) => authorize(user, "transport.manage", { institutionId }).ok}
        />
      ))}
    </Page>
  );
}
