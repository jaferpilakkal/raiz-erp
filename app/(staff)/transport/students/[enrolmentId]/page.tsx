import {
  Bus,
  CalendarDays,
  ChevronDown,
  CircleStop,
  History,
  House,
  ListOrdered,
  MapPin,
  MapPinned,
  Phone,
  Route,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { SkipFields } from "@/components/transport/change-forms";
import { AreaWindow, StopWindow } from "@/components/transport/ChangeWindows";
import { PinWindow } from "@/components/transport/PinWindow";
import { PlaceFields } from "@/components/transport/places";
import { PlaceWindow } from "@/components/transport/PlaceWindow";
import { routeText } from "@/components/transport/route-text";
import { WhatsAppIcon } from "@/components/transport/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { PartIcon, Section } from "@/components/ui/section";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { savePlaceAction } from "@/lib/actions/bus-places";
import { skipMonthsAction } from "@/lib/actions/transport-changes";
import { unlockAction } from "@/lib/actions/unlock";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { loadTransport } from "@/lib/db/fee-structure";
import { enrolmentScope } from "@/lib/db/students";
import { busLinesOf } from "@/lib/db/transport/changes";
import { atPin, childStamp, usesOn, whatsappHref } from "@/lib/db/transport/child";
import { routesFor } from "@/lib/db/transport/places";
import { studentTransport, type StudentTransport } from "@/lib/db/transport/student";
import { monthAt, monthColumns, monthRuns } from "@/lib/fees/terms";
import { formatClass, formatDateTime, formatMoney, formatPhone, formatYear } from "@/lib/format";
import { openMonths } from "@/lib/transport/months";
import { placeStamp } from "@/lib/workflows/transport/places";

/** R3, a student's transport. Fee and admission officers read it, without buttons or switches (R0). */
export default async function StudentTransportPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrolmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { enrolmentId } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(enrolmentId).success) notFound();
  const at = await enrolmentScope(enrolmentId);
  if (!at) notFound();
  const manage = authorize(user, "transport.manage", at).ok;
  if (!manage && !authorize(user, "fee.read", at).ok) notFound();
  const data = await studentTransport(enrolmentId);
  if (!data) notFound();
  const { child, place, uses, activity } = data;
  const here = `/transport/students/${enrolmentId}`;
  // one who is leaving is still shown on the bus, and nothing is saved for them
  const open = child.status === "approved" || child.status === "enrolled";
  const canPlace = manage && open && uses && !place && !child.unbilled && !!child.areaId;
  const canChange = manage && usesOn(child, today()) && !child.unbilled;
  const canVerify = manage && open && uses && child.pinLat !== null && !child.pinVerifiedAt;

  return (
    <Page template="record" data-look="v2" className="grid gap-4 max-md:gap-3">
      <PageHeader
        title={child.name}
        person={child.name}
        dock
        breadcrumb={[
          {
            label: "Students",
            href: manage ? `/transport/students?institution=${child.institutionId}` : undefined,
          },
          { label: child.name },
        ]}
        status={<Badge role={STATUS_ROLE[child.status]}>{STATUS_LABEL[child.status]}</Badge>}
        actions={
          canChange && (
            <>
              <Link
                prefetch={false}
                scroll={false}
                href={`${here}?dialog=area`}
                className={buttonVariants({ variant: "outline" })}
              >
                <MapPin aria-hidden="true" />
                Change area
                <LinkPending />
              </Link>
              <Link
                prefetch={false}
                scroll={false}
                href={`${here}?dialog=stop`}
                className={buttonVariants({ variant: "danger" })}
              >
                <CircleStop aria-hidden="true" />
                Stop transport
                <LinkPending />
              </Link>
            </>
          )
        }
        meta={
          <MetaList>
            {child.admissionNo}
            {child.divisionName ? formatClass(child.gradeName, child.divisionName) : formatClass(child.gradeName)}
            <InstitutionName name={child.institutionName} />
          </MetaList>
        }
      />
      <div className="grid items-start gap-4 max-md:gap-3 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4 max-md:gap-3">
          <Transport
            data={data}
            manage={manage && open}
            placeHref={canPlace ? `${here}?place=1` : null}
            verifyHref={canVerify ? `${here}?dialog=pin` : null}
          />
          {uses && <Parent parent={data.parent} />}
        </div>
        <div className="grid min-w-0 gap-4 max-md:gap-3">
          <Months data={data} canChange={canChange} />
          <Activity notes={activity} />
        </div>
      </div>
      {canVerify && sp.dialog === "pin" && <PinWindow child={child} closeHref={here} />}
      {canPlace && sp.place && <PlaceWindow child={child} closeHref={here} />}
      {canChange && sp.dialog === "area" && <AreaWindow child={child} closeHref={here} />}
      {canChange && sp.dialog === "stop" && (
        <StopWindow child={child} busNumber={place?.busNumber ?? null} closeHref={here} />
      )}
    </Page>
  );
}

/** A value of more letters stands under its label on a phone. */
const SHORT = 18;
const named = (place: StudentTransport["place"]) =>
  place && { name: place.routeName, busNumber: place.busNumber, trip: place.trip };

type Notes = StudentTransport["activity"];
const LATEST = 3;

/** What happened, the newest first: the last few, and the older ones when asked for. */
function Activity({ notes }: { notes: Notes }) {
  const older = notes.slice(LATEST);
  return (
    <Section title="Activity history" icon={History} testId="transport-activity">
      {notes.length ? (
        <>
          <Timeline notes={notes.slice(0, LATEST)} />
          {older.length > 0 && (
            <details className="mt-4">
              <summary className="flex w-fit list-none items-center gap-1 text-sm font-semibold text-primary max-md:-my-3 max-md:min-h-11 [&::-webkit-details-marker]:hidden">
                {older.length} earlier {older.length === 1 ? "change" : "changes"}
                <ChevronDown aria-hidden="true" className="size-4 in-open:rotate-180" />
              </summary>
              <div className="mt-4">
                <Timeline notes={older} />
              </div>
            </details>
          )}
        </>
      ) : (
        <EmptyState>No changes yet.</EmptyState>
      )}
    </Section>
  );
}

const Timeline = ({ notes }: { notes: Notes }) => (
  <ol className="grid gap-4 text-sm">
    {notes.map((n) => (
      <li key={n.id} className="group relative grid gap-1 pl-6">
        <span aria-hidden="true" className="absolute top-2 left-1 size-2 rounded-full bg-primary" />
        <span aria-hidden="true" className="absolute top-5 -bottom-4 left-2 -ml-px w-px bg-border group-last:hidden" />
        <p>{n.summary}</p>
        {n.reason && <p className="text-muted-foreground">Reason: {n.reason}</p>}
        <MetaList>
          {formatDateTime(n.at)}
          {n.by}
        </MetaList>
      </li>
    ))}
  </ol>
);

function Parent({ parent }: { parent: StudentTransport["parent"] }) {
  const whatsapp = whatsappHref(parent);
  const button = buttonVariants({ variant: "outline", className: "max-md:w-11 max-md:px-0" });
  return (
    <Section title="Parent contact" icon={UserRound} testId="transport-parent">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 text-sm">
          <p className="font-semibold wrap-anywhere">{parent.name ?? <Empty />}</p>
          {parent.mobile && <p className="whitespace-nowrap text-muted-foreground">{formatPhone(parent.mobile)}</p>}
        </div>
        {whatsapp && (
          <div className="flex shrink-0 gap-2">
            {parent.mobile && (
              <a href={`tel:${parent.mobile}`} className={button}>
                <Phone aria-hidden="true" />
                <span className="max-md:sr-only">Call</span>
              </a>
            )}
            <a href={whatsapp} target="_blank" rel="noreferrer" className={button}>
              <WhatsAppIcon />
              <span className="max-md:sr-only">WhatsApp</span>
            </a>
          </div>
        )}
      </div>
    </Section>
  );
}

async function Transport({
  data,
  manage,
  placeHref,
  verifyHref,
}: {
  data: StudentTransport;
  manage: boolean;
  placeHref: string | null;
  verifyHref: string | null;
}) {
  const { child, place, uses, pinVerifiedBy } = data;
  if (!uses)
    return (
      <Section title="Transport details" icon={Bus} testId="transport">
        <EmptyState>This student does not use transport.</EmptyState>
      </Section>
    );

  const act = buttonVariants({ variant: "link" });
  const point = place ? place.pickupPoint : child.pickupPoint;
  const route = named(place);
  // until a new area or point begins, the place shown is the old one and the pin is the new one's
  const ahead = place && !atPin(place, child) && child.pickupPoint ? `For ${child.pickupPoint}: ` : "";
  const view = (
    <DescriptionList
      inline
      items={[
        { label: "Area", icon: MapPin, value: place ? place.areaName : child.areaName },
        { label: "Pick-up and drop-off", icon: House, value: point, long: (point?.length ?? 0) > SHORT },
        {
          label: "Map location",
          icon: MapPinned,
          long: child.pinLat !== null,
          value:
            child.pinLat === null ? (
              "Not set"
            ) : child.pinVerifiedAt ? (
              `${ahead}Verified by ${pinVerifiedBy}, ${formatDateTime(child.pinVerifiedAt)}`
            ) : (
              <span className="flex items-start gap-4 max-md:justify-between">
                {ahead}Set by the parent, not verified
                {verifyHref && (
                  <Link prefetch={false} scroll={false} href={verifyHref} className={act}>
                    Verify
                    <LinkPending />
                  </Link>
                )}
              </span>
            ),
        },
        {
          label: "Route",
          icon: Route,
          long: route ? routeText(route).length > SHORT : !!child.unbilled,
          value: route ? (
            routeText(route)
          ) : (
            <span className="inline-flex flex-wrap items-center gap-x-3">
              {child.unbilled ? `Not assigned. ${child.unbilled}.` : "Not assigned"}
              {placeHref && (
                <Link prefetch={false} scroll={false} href={placeHref} className={act}>
                  Assign
                  <LinkPending />
                </Link>
              )}
            </span>
          ),
        },
        // only a child on a route has a place in its order
        ...(place ? [{ label: "Pick-up order", icon: ListOrdered, value: place.number }] : []),
      ]}
    />
  );
  if (!manage || !place || !route)
    return (
      <Section title="Transport details" icon={Bus} testId="transport">
        {view}
      </Section>
    );

  // the routes a save would take (`savePlace`): those that cover the place's area in the days it still has
  const now = today();
  const choices = await routesFor({
    institutionId: child.institutionId,
    areaId: place.areaId,
    from: place.firstDay > now ? place.firstDay : now,
    to: place.lastDay,
    except: child.id,
  });
  const seen = placeStamp(place, place.number);
  return (
    <div className="min-w-0" data-testid="transport">
      <LockSection
        key={seen}
        title="Transport details"
        icon={<PartIcon icon={Bus} />}
        onUnlock={unlockAction.bind(null, "enrolment", "transport", child.id)}
        onSave={savePlaceAction.bind(null, child.id)}
        view={view}
        fields={
          <PlaceFields
            place={{ ...route, routeId: place.routeId, busId: place.busId, number: place.number, of: place.of }}
            choices={choices}
            firstName={child.name.split(" ")[0]!}
            seen={seen}
          />
        }
      />
    </div>
  );
}

/** The year's billed months: ridden, not ridden, and past ones already billed; the coming ones change behind the switch. */
async function Months({ data, canChange }: { data: StudentTransport; canChange: boolean }) {
  const { child } = data;
  const now = today();
  const thisMonth = now.slice(0, 7);
  const months = monthColumns(child.year).map((m) => ({
    ...m,
    on: (child.ticks & (1 << m.bit)) !== 0,
    past: monthAt(m.bit, child.year.startDate) < thisMonth,
  }));
  const title = "Transport schedule";
  const hint = `Academic year ${formatYear(child.yearLabel)}`;
  const view = (
    <div className="grid gap-3">
      <ul className="grid grid-cols-6 gap-2 text-xs sm:grid-cols-10 lg:grid-cols-6 xl:grid-cols-10">
        {months.map((m) => (
          <li
            key={m.bit}
            data-on={m.on}
            className={`rounded-md border py-1 text-center ${
              !m.on
                ? "border-border bg-muted text-subtle-foreground line-through"
                : m.past
                  ? "border-dashed border-primary text-primary"
                  : "border-primary bg-primary text-primary-foreground"
            }`}
          >
            {m.name}
            <span className="sr-only">{!m.on ? ", not billed" : m.past ? ", past and billed" : ", billed"}</span>
          </li>
        ))}
      </ul>
      {child.lines.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {child.lines.map((l) => (
            <li key={l.areaId} className="flex flex-wrap justify-between gap-x-4">
              {child.lines.length > 1 && (
                <span className="text-muted-foreground">
                  {l.areaName}, {monthRuns(l.monthMask, child.year)}
                </span>
              )}
              <span>
                <span className="font-semibold tabular-nums">{formatMoney(l.amount)}</span>
                <span className="text-muted-foreground">/month</span>
              </span>
            </li>
          ))}
          {months.some((m) => m.on && m.past) && (
            <li className="text-xs text-muted-foreground">Dashed months are past and billed.</li>
          )}
        </ul>
      )}
    </div>
  );
  // a skip touches coming months only, up to the day a stop left
  const open =
    canChange && child.areaId
      ? openMonths(child, now, true).filter(
          (b) => !child.until || `${monthAt(b, child.year.startDate)}-01` <= child.until,
        )
      : [];
  if (!open.length)
    return (
      <Section
        title={title}
        icon={CalendarDays}
        hint={<p className="text-xs text-muted-foreground">{hint}</p>}
        testId="transport-months"
      >
        {view}
      </Section>
    );
  const [lines, rate] = await Promise.all([
    busLinesOf(child.feePlanId),
    loadTransport(child.institutionId, child.academicYearId, child.areaId!),
  ]);
  return (
    <div className="min-w-0" data-testid="transport-months">
      <LockSection
        key={child.ticks}
        title={title}
        icon={<PartIcon icon={CalendarDays} />}
        hint={hint}
        onUnlock={unlockAction.bind(null, "enrolment", "transport", child.id)}
        onSave={skipMonthsAction.bind(null, child.id)}
        view={view}
        fields={
          <SkipFields
            seen={childStamp(child)}
            fees={{ year: child.year, lines }}
            areaId={child.areaId!}
            monthly={rate?.monthly ?? 0}
            ticks={child.ticks}
            months={months.map((m) => ({ bit: m.bit, name: m.name, fixed: !open.includes(m.bit) }))}
          />
        }
      />
    </div>
  );
}
