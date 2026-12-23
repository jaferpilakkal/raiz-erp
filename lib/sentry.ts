// What reaches Sentry: errors and stack traces, never form data (architecture §9).

type Scrubbable = {
  exception?: { values?: { value?: string }[] };
  request?: { url?: string; query_string?: unknown; data?: unknown; headers?: unknown; cookies?: unknown };
  transaction?: string;
  contexts?: Record<string, Record<string, unknown> | undefined>;
  breadcrumbs?: unknown[];
};

/**
 * A bus's phone sends its secret code in its query string or body; a family's link carries its token in the address;
 * Nomod's webhook is signed in its headers. So nothing of those requests but the bare address goes with their errors.
 * No request's body or cookies go with any: a form, a password and a payer's details are all sent that way.
 */
const SECRET = ["/api/bus-position", "/api/nomod/", "/family/", "/pay/"];
// a payment link's token is part of its path
const bare = (url: string) => url.split("?")[0]!.replace(/(\/pay\/)[A-Za-z0-9_-]{43}/, "$1[removed]");

function scrubSecrets(event: Scrubbable) {
  // a link's token can also sit in an earlier step of the trail, whatever address failed
  if (event.breadcrumbs)
    event.breadcrumbs = JSON.parse(
      JSON.stringify(event.breadcrumbs)
        .replace(/token=[^&"\\\s]+/g, "token=[removed]")
        .replace(/(\/pay\/)[A-Za-z0-9_-]{43}/g, "$1[removed]"),
    ) as unknown[];
  const { request, contexts } = event;
  delete request?.data;
  delete request?.cookies;
  if (event.transaction) event.transaction = bare(event.transaction);
  const path = contexts?.nextjs?.request_path;
  if (![request?.url, path].some((u) => typeof u === "string" && SECRET.some((s) => u.includes(s)))) return;
  if (request) {
    delete request.query_string;
    delete request.headers;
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
  scrubSecrets(event);
  return event;
}
