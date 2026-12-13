// The parent's half-filled admission form, kept on their own phone or computer until it is sent (the owner, 13 Dec
// 2026; docs/standards.md → Security). Nothing here reaches the server.
const KEY = "raiz-admission-form";
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

export type Draft = Record<string, string>;

/** What may be kept: the typed answers. Never a file or the photo, an uploaded document's token, or the bots' box. */
export const draftValues = (form: Iterable<[string, FormDataEntryValue]>): Draft =>
  Object.fromEntries(
    [...form].filter(
      (e): e is [string, string] => typeof e[1] === "string" && e[1] !== "" && !/^(doc\.|website$|\$)/.test(e[0]),
    ),
  );

// A browser may refuse storage (private browsing, a full disk): the form then simply starts empty.
export function saveDraft(values: Draft, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: now, values }));
    sessionStorage.setItem(KEY, String(now)); // which answers are this tab's, for forgetSentDraft
  } catch {}
}

export function forgetDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

/**
 * Once the form is received: removes the answers this tab sent, never another child's begun since. Once for each
 * `reference`: its page opened again (the browser's Back) is not about the answers kept by then.
 */
export function forgetSentDraft(reference: string) {
  try {
    const done = `${KEY}:${reference}`;
    if (sessionStorage.getItem(done)) return;
    sessionStorage.setItem(done, "received");
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number } | null;
    if (kept && String(kept.at) === sessionStorage.getItem(KEY)) forgetDraft();
    sessionStorage.removeItem(KEY);
  } catch {}
}

/** The answers kept in the last seven days; older ones are removed. */
export function readDraft(now = Date.now()): Draft | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number; values: Draft } | null;
    if (kept && now - kept.at < KEPT_MS) {
      sessionStorage.setItem(KEY, String(kept.at));
      return kept.values;
    }
  } catch {}
  forgetDraft();
  return undefined;
}
