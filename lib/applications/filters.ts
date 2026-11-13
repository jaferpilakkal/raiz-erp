import { z } from "zod";
import { SIBLING_FILTERS, STATUS_TABS, type Filters } from "@/lib/db/applications";

const schema = z.object({
  status: z.enum(STATUS_TABS).optional().catch(undefined),
  institutionId: z.string().uuid().optional().catch(undefined),
  type: z.enum(["new", "re_registration"]).optional().catch(undefined),
  sibling: z.enum(SIBLING_FILTERS).optional().catch(undefined),
  q: z.string().max(80).optional().catch(undefined),
});

/** Query string → filters. Anything unrecognised is ignored, never an error. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const f = schema.parse({
    status: one("status"),
    institutionId: one("institution"),
    type: one("type"),
    sibling: one("sibling"),
    q: one("q"),
  });
  return Object.fromEntries(
    Object.entries(f).filter(([, v]) => v !== undefined && v !== "" && v !== "all" && v !== "any"),
  );
}
