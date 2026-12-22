// What reaches Sentry: errors and stack traces, never form data (architecture §9).

type Scrubbable = {
  exception?: { values?: { value?: string }[] };
  request?: { url?: string; query_string?: unknown; data?: unknown };
  contexts?: Record<string, Record<string, unknown> | undefined>;
};

/** A bus's phone sends its secret code in its query string or body, so neither goes with an error of that address. */
const PHONE = "/api/bus-position";
const bare = (url: string) => url.split("?")[0]!;

function scrubPhone({ request, contexts }: Scrubbable) {
  const path = contexts?.nextjs?.request_path;
  if (![request?.url, path].some((u) => typeof u === "string" && u.includes(PHONE))) return;
  if (request) {
    delete request.data;
    delete request.query_string;
    if (request.url) request.url = bare(request.url);
  }
  if (typeof path === "string") contexts!.nextjs!.request_path = bare(path);
}

/**
 * Sentry's `beforeSend`: a failed query's error message ends with its parameters (drizzle's DrizzleQueryError), which
 * for approval are a child's and parents' details. The query text stays: it holds placeholders, not values.
 */
export function scrubEvent<E extends Scrubbable>(event: E): E {
  for (const v of event.exception?.values ?? [])
    if (v.value) v.value = v.value.replace(/\nparams: [\s\S]*$/, "\nparams: [removed]");
  scrubPhone(event);
  return event;
}
