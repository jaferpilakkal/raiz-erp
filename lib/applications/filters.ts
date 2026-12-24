import { z } from "zod";
import { SIBLING_FILTERS, STATUS_TABS, type Filters } from "@/lib/db/applications";
import { yearName } from "@/lib/validators/application";

const schema = z.object({
  status: z.enum(STATUS_TABS).optional().catch(undefined),
  institutionId: z.string().uuid().optional().catch(undefined),
  type: z.enum(["new", "re_registration"]).optional().catch(undefined),
  sibling: z.enum(SIBLING_FILTERS).optional().catch(undefined),
  q: z.string().trim().max(80).optional().catch(undefined),
  year: yearName,
});

/**
 * Query string → filters. Anything unrecognised is ignored, never an error. No status (or an unknown one) is
 * Submitted, the tab people work from; `all` is every status (the owner, 9 Dec 2026). A search looks in every status,
 * whichever tab is open (the owner, 12 Dec 2026). With a year there is no status: the list is that year's forms that wait.
 */
export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const f = schema.parse({
    status: one("status"),
    institutionId: one("institution"),
    type: one("type"),
    sibling: one("sibling"),
    q: one("q"),
    year: one("year"),
  });
  return Object.fromEntries(
    Object.entries({ ...f, status: f.q || f.year ? undefined : (f.status ?? "submitted") }).filter(
      ([, v]) => v !== undefined && v !== "" && v !== "all" && v !== "any",
    ),
  );
}
