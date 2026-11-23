"use client";

import { Lock, LockOpen } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions/auth";

type Props = {
  title: string;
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
 * only once the server has recorded who unlocked (ADR-021). Relocks on save, cancel or leaving.
 */
export function LockSection({
  title,
  view,
  fields,
  onSave,
  onUnlock,
  confirmText = "Unlock this section? Changes are recorded with your name.",
  closed = false,
}: Props) {
  const [unlocked, setUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // a save's warning (a move over capacity), once saved
  const form = useRef<HTMLFormElement>(null);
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

  async function toggle() {
    if (unlocked) return relock();
    if (!window.confirm(confirmText)) return;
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

  const details = error ? Object.values(error.fields ?? {}).filter((m) => m !== error.message) : [];
  const alertBox = error && (
    <div
      ref={alert}
      tabIndex={-1}
      role="alert"
      className="rounded-lg bg-status-closed-soft px-4 py-3 text-sm text-status-closed"
    >
      <p>
        {error.message}
        {error.suggestion && ` Next free now: ${error.suggestion}.`}
      </p>
      {details.length > 0 && (
        <ul className="list-disc pl-5">
          {details.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <section
      className="rounded-xl border bg-card p-5 data-[unlocked=true]:border-primary/60 data-[unlocked=true]:shadow-[0_0_0_3px_var(--color-status-office-soft)]"
      data-unlocked={unlocked}
    >
      <div className="mb-4 flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {!closed && (
          <button
            type="button"
            role="switch"
            aria-checked={unlocked}
            aria-label={`Unlock ${title}`}
            aria-busy={unlocking}
            disabled={unlocking}
            onClick={toggle}
            className="grid size-9 place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary hover:text-primary aria-checked:border-primary aria-checked:text-primary"
          >
            {unlocked ? (
              <LockOpen aria-hidden="true" className="size-4" />
            ) : (
              <Lock aria-hidden="true" className="size-4" />
            )}
          </button>
        )}
      </div>
      {open ? (
        <form ref={form} onSubmit={submit} className="flex flex-col gap-4">
          {fields}
          {alertBox}
          <div className="flex gap-2">
            <Button pending={saving}>Save</Button>
            <Button type="button" variant="outline" onClick={relock}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          {alertBox && <div className="mb-4">{alertBox}</div>}
          {notice && (
            <p role="status" className="mb-4 rounded-lg bg-status-parent-soft px-4 py-3 text-sm text-status-parent">
              {notice}
            </p>
          )}
          {view}
        </>
      )}
    </section>
  );
}
