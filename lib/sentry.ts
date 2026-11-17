// What reaches Sentry: errors and stack traces, never form data (architecture §9).

type Scrubbable = { exception?: { values?: { value?: string }[] } };

/**
 * Sentry's `beforeSend`: a failed query's error message ends with its parameters (drizzle's DrizzleQueryError), which
 * for approval are a child's and parents' details. The query text stays: it holds placeholders, not values.
 */
export function scrubEvent<E extends Scrubbable>(event: E): E {
  for (const v of event.exception?.values ?? [])
    if (v.value) v.value = v.value.replace(/\nparams: [\s\S]*$/, "\nparams: [removed]");
  return event;
}
