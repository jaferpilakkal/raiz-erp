"use client";

import { ChevronDown, Lock, LockOpen } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SECTION_TITLE, SectionLine } from "@/components/ui/section";
import { Tooltip } from "@/components/ui/tooltip";
import type { ActionResult } from "@/lib/actions/auth";

type Props = {
  title: string;
  /** The part's icon, already drawn: a page on the server cannot hand over a component. */
  icon?: ReactNode;
  /** A few words that belong to the title: the year the part is about. */
  hint?: ReactNode;
  /** Read-only record view, always shown while locked. */
  view: ReactNode;
  /** Inputs shown only while unlocked. */
  fields: ReactNode;
  /** Receives the form data (a server action works here); the section relocks when it resolves ok. */
  onSave: (data: FormData) => Promise<ActionResult>;
  /** Records who unlocked (a server action); the section opens only when it resolves ok. */
  onUnlock: () => Promise<ActionResult>;
  confirmText?: string;
  /** A decided record: shown without the switch. */
  closed?: boolean;
  /** Lay the fields out in the form grid (one column up to 480 px, two above); a section with its own layout leaves it off. */
  grid?: boolean;
  /** One of a page's many: on a phone its title alone, until it is pressed (ADR-062). */
  fold?: boolean;
  /** What a folded section holds, in a few words under its title. */
  summary?: string;
};

type Failure = Extract<ActionResult, { ok: false }>["error"];

// the request itself failed (connection lost, a server error, a new deployment): say so, and let Save be pressed again
const NOT_SAVED: Failure = { code: "not_saved", message: "Not saved. Try again; if this repeats, reload the page." };
const NOT_UNLOCKED: Failure = {
  code: "not_unlocked",
  message: "Not unlocked: the unlock could not be recorded. Try again; if this repeats, reload the page.",
};

/**
 * Every saved section is a read-only record behind a small unlabelled lock switch. Switching on asks once and opens
 * only once the server has recorded who unlocked (ADR-021). Relocks on save, cancel or leaving. On a phone it is a
 * white surface, its title and its switch the first line (ADR-064).
 */
export function LockSection({
  title,
  icon,
  hint,
  view,
  fields,
  onSave,
  onUnlock,
  confirmText = "Unlock this section? Changes are recorded with your name.",
  closed = false,
  grid = false,
  fold = false,
  summary,
}: Props) {
  const [shown, setShown] = useState(!fold);
  const folded = shown ? "" : "max-md:hidden";
  const [unlocked, setUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [asking, setAsking] = useState(false); // the unlock question is open
  const [error, setError] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // a save's warning (a move over capacity), once saved
  const form = useRef<HTMLFormElement>(null);
  const switchRef = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLDivElement>(null);

  // leaving the page relocks (component unmounts); also relock if the tab is hidden for navigation
  useEffect(() => () => setUnlocked(false), []);

  const open = unlocked && !closed; // a form decided while a section was unlocked shows its record

  // unlocking moves focus to the first field
  useEffect(() => {
    if (open) form.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus();
  }, [open]);

  // a refusal is shown where the user is looking, and the refused inputs are marked
  useEffect(() => {
    const f = form.current; // none while locked: a refused unlock shows only the alert
    for (const el of f?.querySelectorAll("[aria-invalid]") ?? []) el.removeAttribute("aria-invalid");
    if (!error) return;
    for (const name of Object.keys(error.fields ?? {}))
      for (const el of f?.querySelectorAll(`[name="${CSS.escape(name)}"]`) ?? [])
        el.setAttribute("aria-invalid", "true");
    alert.current?.focus();
    alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  function relock() {
    setUnlocked(false);
    setError(null);
  }

  function toggle() {
    if (unlocked) return relock();
    setAsking(true); // asked every time, in the agreed words; `unlock` runs only once it is confirmed
  }

  async function unlock() {
    setError(null);
    setNotice(null);
    setUnlocking(true);
    const result = await onUnlock().catch((): ActionResult => ({ ok: false, error: NOT_UNLOCKED }));
    setUnlocking(false);
    if (result.ok) setUnlocked(true);
    else setError(result.error);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const result = await onSave(new FormData(e.currentTarget)).catch((): ActionResult => ({
      ok: false,
      error: NOT_SAVED,
    }));
    setSaving(false);
    if (!result.ok) return setError(result.error);
    relock();
    setNotice(result.message ?? null);
  }

  // "Unlock this section? Changes are recorded with your name." is one sentence of question, one of what will happen
  const cut = confirmText.indexOf("? ");
  const question = cut < 0 ? confirmText : confirmText.slice(0, cut + 1);
  const consequence = cut < 0 ? null : confirmText.slice(cut + 2);

  const details = error ? Object.values(error.fields ?? {}).filter((m) => m !== error.message) : [];
  const alertBox = error && (
    <Alert tone="danger" refusal ref={alert}>
      <p>
        {error.message}
        {error.suggestion && ` Next free now: ${error.suggestion}.`}
      </p>
      {details.length > 0 && (
        <ul className="list-disc ml-5">
          {details.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
  return (
    <section
      // locked, a titled part of the page; unlocked, the one box on it, so what is open to change is plain
      className="min-w-0 data-[unlocked=true]:rounded-lg data-[unlocked=true]:border data-[unlocked=true]:border-primary data-[unlocked=true]:p-4"
      data-surface=""
      data-part=""
      data-unlocked={unlocked}
    >
      <div
        data-part-head=""
        className={`relative flex min-h-8 items-center gap-3 md:mb-3 ${fold || !closed ? `max-md:-mt-1 max-md:min-h-11 ${shown ? "max-md:mb-1" : "max-md:-mb-1"}` : "max-md:mb-2"}`}
      >
        {icon}
        <div data-summary={shown ? undefined : summary} className="contents max-md:block max-md:min-w-0 max-md:flex-1">
          <h2 className={`${SECTION_TITLE} max-md:text-base`}>{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <SectionLine />
        {fold && !unlocked && (
          // the whole line presses it; the switch stands beside it once the section is open
          <button
            type="button"
            aria-expanded={shown}
            aria-label={`Show ${title}`}
            onClick={() => setShown(!shown)}
            className="grid size-6 place-items-center text-muted-foreground after:absolute after:inset-0 md:hidden"
          >
            <ChevronDown aria-hidden="true" className={`size-5 transition-transform ${shown ? "rotate-180" : ""}`} />
          </button>
        )}
        {!closed && (
          <span className={`relative z-1 inline-flex ${folded}`}>
            <Tooltip content={unlocked ? "Lock this section" : "Unlock to change"}>
              <Button
                type="button"
                variant="icon"
                size="icon"
                ref={switchRef}
                role="switch"
                aria-checked={unlocked}
                aria-label={`Unlock ${title}`}
                aria-busy={unlocking}
                disabled={unlocking}
                onClick={toggle}
              >
                {unlocked ? (
                  <LockOpen aria-hidden="true" className="size-4" />
                ) : (
                  <Lock aria-hidden="true" className="size-4" />
                )}
              </Button>
            </Tooltip>
          </span>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={question}
        confirm="Unlock"
        onConfirm={unlock}
        returnFocus={switchRef}
      >
        {consequence}
      </ConfirmDialog>
      {open ? (
        <form ref={form} onSubmit={submit} className="flex flex-col gap-4">
          {grid ? (
            <div className="@container">
              <div className="grid grid-cols-1 gap-4 @min-[480px]:grid-cols-2">{fields}</div>
            </div>
          ) : (
            fields
          )}
          {alertBox}
          <div className="-mx-4 -mb-4 flex gap-2 rounded-b-lg border-t bg-muted px-4 py-3 max-md:sticky max-md:bottom-(--tabs) max-md:z-10 max-md:*:flex-1">
            <Button pending={saving}>Save</Button>
            <Button type="button" variant="secondary" onClick={relock}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className={folded}>
          {alertBox && <div className="mb-4">{alertBox}</div>}
          {notice && (
            <div role="status" className="mb-4">
              <Alert tone="warning">{notice}</Alert>
            </div>
          )}
          {view}
        </div>
      )}
    </section>
  );
}
