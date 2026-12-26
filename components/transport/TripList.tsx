import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { LockSection } from "@/components/LockSection";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { saveOrderAction } from "@/lib/actions/bus-places";
import { unlockAction } from "@/lib/actions/unlock";
import { orderStamp, type BusTrip } from "@/lib/db/transport/bus-list";
import { whatsappHref } from "@/lib/db/transport/child";
import { formatClass, formatMonthName, formatPhone } from "@/lib/format";

type Row = BusTrip["rows"][number];

const call = buttonVariants({ variant: "icon", size: "icon" });

function title({ trip, routes }: BusTrip, trips: number) {
  const on = routes.length ? ` on the ${routes.join(" and ")} ${routes.length === 1 ? "route" : "routes"}` : "";
  return `Students${on}${trips > 1 ? `, ${trip === 1 ? "first" : "second"} trip` : ""}`;
}

/** Why the numbers have a gap (gap 4). */
function skipNote({ skipped }: BusTrip) {
  if (!skipped.length) return null;
  const months = [...new Set(skipped.map(formatMonthName))].join(" or ");
  return skipped.length === 1
    ? `1 student skips ${months} and keeps the number.`
    : `${skipped.length} students skip ${months} and keep their numbers.`;
}

/**
 * One trip's list on a bus's page (R6), its order behind the switch. `opens` answers whether the reader keeps transport
 * at a child's institution: the other institution's children are a name and no more.
 */
export function TripList({
  busId,
  t,
  trips,
  shared,
  opens,
}: {
  busId: string;
  t: BusTrip;
  trips: number;
  shared: boolean;
  opens: (institutionId: string) => boolean;
}) {
  const heading = title(t, trips);
  const note = skipNote(t);
  const columns = (changing: boolean): Column<Row>[] => [
    {
      key: "order",
      header: "Order",
      type: "numeric",
      cell: (r) =>
        changing ? (
          <Input
            name={`order.${r.placeId}`}
            type="number"
            min={1}
            required
            defaultValue={r.number}
            aria-label={`Order of ${r.name}`}
            className="w-20"
          />
        ) : (
          r.number
        ),
    },
    {
      key: "name",
      header: "Student",
      phone: "title",
      cell: (r) => (
        <>
          {opens(r.institutionId) ? (
            <Link prefetch={false} href={`/transport/students/${r.enrolmentId}`} className={ROW_LINK}>
              {r.name}
            </Link>
          ) : (
            r.name
          )}
          {shared && (
            <span className="block text-xs">
              <InstitutionName name={r.institutionName} />
            </span>
          )}
        </>
      ),
    },
    { key: "class", header: "Class", phone: "line", cell: (r) => formatClass(r.gradeName, r.divisionName) },
    {
      key: "point",
      header: "Pick-up and drop point",
      cell: (r) => (
        <>
          {r.pickupPoint}
          {r.pinUnverified && <span className="block text-xs text-muted-foreground">Pin not verified</span>}
        </>
      ),
    },
    {
      key: "parent",
      header: "Parent",
      cell: (r) => (
        <>
          {r.parent.name}
          {r.parent.mobile && (
            <span className="block whitespace-nowrap text-xs text-muted-foreground">
              {formatPhone(r.parent.mobile)}
            </span>
          )}
        </>
      ),
    },
    {
      key: "contact",
      header: "",
      type: "actions",
      cell: (r) => {
        const whatsapp = whatsappHref(r.parent);
        const who = r.parent.name ?? `the parent of ${r.name}`;
        return (
          <>
            {r.parent.mobile && (
              <a href={`tel:${r.parent.mobile}`} className={call} aria-label={`Call ${who}`} title="Call">
                <Phone aria-hidden="true" className="size-4" />
              </a>
            )}
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className={call}
                aria-label={`WhatsApp ${who}`}
                title="WhatsApp"
              >
                <MessageCircle aria-hidden="true" className="size-4" />
              </a>
            )}
          </>
        );
      },
    },
  ];
  const table = (changing: boolean) => (
    <div className="grid gap-2">
      <Table
        label={heading}
        columns={columns(changing)}
        rows={t.rows}
        rowId={(r) => r.placeId}
        empty={<EmptyState>No students ride this trip.</EmptyState>}
      />
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
  const seen = orderStamp(t.rows);
  return (
    <div className="min-w-0" data-testid={`trip-${t.trip}`}>
      <LockSection
        key={seen}
        title={heading}
        closed={!t.rows.length}
        onUnlock={unlockAction.bind(null, "bus", "order", busId)}
        onSave={saveOrderAction.bind(null, busId, t.trip)}
        view={table(false)}
        fields={
          <>
            <input type="hidden" name="seen" value={seen} />
            {table(true)}
          </>
        }
      />
    </div>
  );
}
