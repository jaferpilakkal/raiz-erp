// The printed bus list (R9): a print view, not a stored document (gap 18), and every printing is recorded.
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { exportLog } from "@/lib/db/schema";
import { busRecord } from "@/lib/db/transport/buses";
import { busTrips } from "@/lib/db/transport/bus-list";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { withActor } from "@/lib/db/with-actor";

/** What the pages print, for whoever may open the bus's page; null for anyone else. */
export async function printBusList(user: AuthUser, busId: string) {
  if (!(await busInstitutionFor(user, busId))) return null;
  const day = today();
  const [bus, trips] = await Promise.all([busRecord(busId), busTrips(busId, day)]);
  if (!bus) return null;
  await withActor(user.id, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: user.id,
      what: "bus_list",
      filters: { busId, day },
      rowCount: trips.reduce((n, t) => n + t.rows.length, 0),
    }),
  );
  return { bus, trips, day };
}
