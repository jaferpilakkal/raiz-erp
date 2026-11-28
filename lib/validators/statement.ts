import { z } from "zod";

/** `?term=<1|2|3>` of the term statement; anything else is a 404. */
export const statementParams = z.object({ id: z.uuid(), term: z.coerce.number().int().min(1).max(3) });
