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
import { buttonVariants } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/description-list";
import { Empty } from "@/components/ui/empty";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { savePlaceAction } from "@/lib/actions/bus-places";
import { skipMonthsAction } from "@/lib/actions/transport-changes";
import { unlockAction } from "@/lib/actions/unlock";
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
import { formatClass, formatDateTime, formatMoney, formatPhone } from "@/lib/format";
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
  const header = buttonVariants({ variant: "secondary" });

  return (
    <Page template="record" className="grid gap-5">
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
        actions={
          canChange && (
            <>
              <Link prefetch={false} scroll={false} href={`${here}?dialog=area`} className={header}>
                Change area
                <LinkPending />
              </Link>
              <Link prefetch={false} scroll={false} href={`${here}?dialog=stop`} className={header}>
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
      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
        <Transport
          data={data}
          manage={manage && open}
          placeHref={canPlace ? `${here}?place=1` : null}
          verifyHref={canVerify ? `${here}?dialog=pin` : null}
        />
        <div className="grid min-w-0 gap-6">
          <Months data={data} canChange={canChange} />
          <Section title="Activity" testId="transport-activity">
            {activity.length ? (
              <ul className="grid gap-3 text-sm">
                {activity.map((n) => (
                  <li key={n.id}>
                    <p>{n.summary}</p>
                    {n.reason && <p>Reason: {n.reason}</p>}
                    <p className="text-xs text-muted-foreground">
                      {n.by}, {formatDateTime(n.at)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>Nothing has happened yet.</EmptyState>
            )}
          </Section>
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
  const { child, place, uses, parent, pinVerifiedBy } = data;
  const whatsapp = whatsappHref(parent);
  if (!uses)
    return (
      <Section title="Transport" testId="transport">
        <EmptyState>This student does not use transport.</EmptyState>
      </Section>
    );

  const small = buttonVariants({ variant: "secondary", size: "sm" });
  const named = place && { name: place.routeName, busNumber: place.busNumber, trip: place.trip };
  // until a new area or point begins, the place shown is the old one and the pin is the new one's
  const ahead = place && !atPin(place, child) && child.pickupPoint ? `For ${child.pickupPoint}: ` : "";
  const view = (
    <DescriptionList
      inline
      items={[
        { label: "Area", value: place ? place.areaName : child.areaName },
        { label: "Pick-up and drop point", value: place ? place.pickupPoint : child.pickupPoint },
        {
          label: "Pick-up pin",
          value:
            child.pinLat === null ? (
              "Not placed yet"
            ) : child.pinVerifiedAt ? (
              `${ahead}Verified by ${pinVerifiedBy}, ${formatDateTime(child.pinVerifiedAt)}`
            ) : (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {ahead}Placed by the parent, not verified
                {verifyHref && (
                  <Link prefetch={false} scroll={false} href={verifyHref} className={small}>
                    Verify
                    <LinkPending />
                  </Link>
                )}
              </span>
            ),
        },
        {
          label: "Route",
          value: named ? (
            routeText(named)
          ) : (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {child.unbilled ? `Not assigned. ${child.unbilled}.` : "Not assigned"}
              {placeHref && (
                <Link prefetch={false} scroll={false} href={placeHref} className={small}>
                  Place
                  <LinkPending />
                </Link>
              )}
            </span>
          ),
        },
        { label: "Pick-up order", value: place?.number },
        {
          label: "Parent",
          value: (
            <span className="grid justify-items-start gap-2">
              <span>
                {parent.name ?? <Empty />}
                {parent.mobile && (
                  <>
                    , <span className="whitespace-nowrap">{formatPhone(parent.mobile)}</span>
                  </>
                )}
              </span>
              {whatsapp && (
                <span className="flex gap-2">
                  {parent.mobile && (
                    <a href={`tel:${parent.mobile}`} className={small}>
                      Call
                    </a>
                  )}
                  <a href={whatsapp} target="_blank" rel="noreferrer" className={small}>
                    WhatsApp
                  </a>
                </span>
              )}
            </span>
          ),
        },
      ]}
    />
  );
  if (!manage || !place || !named)
    return (
      <Section title="Transport" testId="transport">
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
        title="Transport"
        onUnlock={unlockAction.bind(null, "enrolment", "transport", child.id)}
        onSave={savePlaceAction.bind(null, child.id)}
        view={view}
        fields={
          <PlaceFields
            place={{ ...named, routeId: place.routeId, busId: place.busId, number: place.number, of: place.of }}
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
  const title = `Months, ${child.yearLabel.replace("-", " to ")}`;
  const view = (
    <div className="grid gap-3">
      <ul className="flex flex-wrap gap-2 text-xs">
        {months.map((m) => (
          <li
            key={m.bit}
            data-on={m.on}
            className={`min-w-11 rounded-md border px-2 py-1 text-center ${
              !m.on
                ? "border-border text-subtle-foreground line-through"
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
        <div className="text-xs text-muted-foreground">
          {months.some((m) => m.on && m.past) && <p>Dashed months are past and billed.</p>}
          {child.lines.length === 1 ? (
            <p>{formatMoney(child.lines[0]!.amount)} a month.</p>
          ) : (
            child.lines.map((l) => (
              <p key={l.areaId}>
                {l.areaName}, {monthRuns(l.monthMask, child.year)}: {formatMoney(l.amount)} a month.
              </p>
            ))
          )}
        </div>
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
      <Section title={title} testId="transport-months">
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
