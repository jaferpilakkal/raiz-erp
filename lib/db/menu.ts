import type { AuthUser } from "@/lib/authz";
import { pendingRefundRequests } from "@/lib/db/refund-requests";
import type { Counts } from "@/lib/portals";

/**
 * The numbers the menu shows: what waits behind a link, and so on its portal's tile (ADR-052; N1: nothing new is
 * counted). A link that gets a number later adds its count here and names it in `lib/portals`.
 */
export async function menuCounts(user: AuthUser): Promise<Counts> {
  // for whoever may refund, with how many wait (the owner, 8 Dec 2026); 0 for everyone else, without a query
  return { refunds: await pendingRefundRequests(user) };
}
