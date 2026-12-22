import { Dialog } from "@/components/Dialog";
import { ChangeAreaForm, StopForm } from "@/components/transport/change-forms";
import { today } from "@/lib/db/applications";
import { areaChoices, busLinesOf } from "@/lib/db/transport/changes";
import { childStamp, type TransportChild } from "@/lib/db/transport/child";
import { placesOf } from "@/lib/db/transport/places";
import { bitsOf, monthAt } from "@/lib/fees/terms";
import { formatMonthName } from "@/lib/format";
import { lastOf, neverOpen, openMonths } from "@/lib/transport/months";

const firstName = (c: TransportChild) => c.name.split(" ")[0]!;
const label = (c: TransportChild, bit: number) => formatMonthName(`${monthAt(bit, c.year.startDate)}-01`);
const Nothing = () => <p className="text-sm">No month of this year can be changed any more.</p>;

/** "Change area" (R3). The caller has checked that the child rides, is billed and is the reader's to change. */
export async function AreaWindow({ child, closeHref }: { child: TransportChild; closeHref: string }) {
  const now = today();
  const months = openMonths(child, now)
    .map((bit) => {
      const first = `${monthAt(bit, child.year.startDate)}-01`;
      return { bit, label: label(child, bit), first, day: [first, child.startDate, now].sort().at(-1)! };
    })
    .filter((m) => !child.until || m.first <= child.until);
  const [areas, lines, places] = await Promise.all([
    areaChoices(child, child.until ?? child.endDate, now),
    busLinesOf(child.feePlanId),
    placesOf([child.id]),
  ]);
  return (
    <Dialog title="Change area" closeHref={closeHref} closeButton={!months.length}>
      {months.length ? (
        <ChangeAreaForm
          enrolmentId={child.id}
          seen={childStamp(child)}
          closeHref={closeHref}
          firstName={firstName(child)}
          fees={{ year: child.year, lines }}
          areas={areas}
          areaId={child.areaId}
          pickupPoint={child.pickupPoint}
          months={months}
          places={places}
        />
      ) : (
        <Nothing />
      )}
    </Dialog>
  );
}

/** "Stop transport" (R3). */
export async function StopWindow({
  child,
  busNumber,
  closeHref,
}: {
  child: TransportChild;
  busNumber: string | null;
  closeHref: string;
}) {
  const now = today();
  const months = openMonths(child, now)
    .slice(0, -1)
    // before the first month ridden it is "None, never rode"
    .filter((b) => b >= bitsOf(child.ticks)[0]! && (!child.until || lastOf(child, b) < child.until))
    .map((bit) => ({ bit, label: label(child, bit), day: lastOf(child, bit) }));
  const never = neverOpen(child, now);
  return (
    <Dialog title="Stop transport" closeHref={closeHref} closeButton={!months.length && !never}>
      {months.length || never ? (
        <StopForm
          enrolmentId={child.id}
          seen={childStamp(child)}
          closeHref={closeHref}
          firstName={firstName(child)}
          busNumber={busNumber}
          fees={{ year: child.year, lines: await busLinesOf(child.feePlanId) }}
          months={months}
          never={never}
        />
      ) : (
        <Nothing />
      )}
    </Dialog>
  );
}
