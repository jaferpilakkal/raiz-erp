import { Dialog } from "@/components/Dialog";
import { AcceptForm, DeclineForm } from "@/components/transport/request-forms";
import { today } from "@/lib/db/applications";
import { areaChoices, busLinesOf } from "@/lib/db/transport/changes";
import { childStamp, transportChild } from "@/lib/db/transport/child";
import type { TransportRequestRow } from "@/lib/db/transport/requests";
import { billedMonths, bitsOf } from "@/lib/fees/terms";
import { formatMoney } from "@/lib/format";
import { transportChange } from "@/lib/transport/change";
import { firstOf, lastOf, monthWords } from "@/lib/transport/months";
import { requestChange } from "@/lib/transport/request";

const DOES = { start: "starts transport", stop: "stops transport", skip: "skips months" } as const;

/** "Accept" (R8): the change as it can still be made today. */
export async function AcceptWindow({ request: r, closeHref }: { request: TransportRequestRow; closeHref: string }) {
  const now = today();
  const c = (await transportChild(r.enrolmentId))!;
  const lines = await busLinesOf(c.feePlanId);
  // the months do not depend on the price or the routes
  const asked = requestChange(r, c, now);
  const title = `Accept: ${r.name} ${DOES[r.kind]}`;
  const nothing = (text: string) => (
    <Dialog title={title} closeHref={closeHref}>
      <p className="text-sm">{text}</p>
    </Dialog>
  );
  if (!asked) return nothing("Nothing is left to change. Decline the request.");
  if (asked.kind === "skip" && !asked.bus.ticks)
    return nothing("No month would stay on. Decline the request, and use Stop transport on the student’s page.");

  let area;
  if (asked.kind === "start") {
    // the seats are those of the days the child will ride, as the save counts them
    const last = bitsOf(asked.months).at(-1)!;
    const to = last < bitsOf(billedMonths(c.year.termMonths)).at(-1)! ? lastOf(c, last) : c.endDate;
    const day = [firstOf(c, bitsOf(asked.months)[0]!), now].sort().at(-1)!;
    area = (await areaChoices(c, to, day)).find((a) => a.id === r.areaId);
    if (!area || area.monthly === null)
      return nothing(`${r.areaName} has no price for this school year. Set one in Masters first.`);
  }
  // only a start can open a new line, at this price; an area the plan billed before is billed at its old price again
  const change = requestChange(r, c, now, area?.monthly ?? 0)!;
  const price = lines.find((l) => l.areaId === r.areaId)?.amount ?? area?.monthly;
  const months = { label: "Months", value: monthWords(change.months, c.year) };
  return (
    <Dialog title={title} closeHref={closeHref} closeButton={false}>
      <AcceptForm
        key={r.id}
        requestId={r.id}
        seen={childStamp(c)}
        closeHref={closeHref}
        firstName={r.name.split(" ")[0]!}
        facts={
          area
            ? [
                { label: "Area", value: `${area.name}, ${formatMoney(price!)} a month` },
                { label: "Pick-up and drop point", value: r.pickupPoint! },
                months,
              ]
            : [months]
        }
        routes={area?.routes}
        areaName={r.areaName}
        stops={change.kind === "stop" ? (change.last === null ? "never" : "after") : undefined}
        difference={transportChange(c.year, lines, change.bus).difference}
      />
    </Dialog>
  );
}

export function DeclineWindow({ request: r, closeHref }: { request: TransportRequestRow; closeHref: string }) {
  return (
    <Dialog title={`Decline ${r.name}’s request?`} closeHref={closeHref} closeButton={false}>
      <DeclineForm key={r.id} requestId={r.id} closeHref={closeHref} />
    </Dialog>
  );
}
