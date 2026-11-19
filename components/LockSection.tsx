"use client";

import { LoaderCircle, Lock, LockOpen } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ActionResult } from "@/lib/actions/auth";

type Props = {
  title: string;
  /** Read-only record view, always shown while locked. */
  view: ReactNode;
  /** Inputs shown only while unlocked. */
  fields: ReactNode;
  /** Receives the form data (a server action works here); the section relocks when it resolves ok. */
  onSave: (data: FormData) => Promise<ActionResult>;
  /** Called once after the user confirms the unlock, so the caller can record who unlocked. */
  onUnlock?: () => void;
  confirmText?: string;
  /** A decided record: shown without the switch. */
  closed?: boolean;
};

type Failure = Extract<ActionResult, { ok: false }>["error"];

// the request itself failed (connection lost, a server error, a new deployment): say so, and let Save be pressed again
const NOT_SAVED: Failure = { code: "not_saved", message: "Not saved. Try again; if this repeats, reload the page." };

/** Every saved section is a read-only record behind a small unlabelled lock switch. Relocks on save, cancel or leaving. */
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
  const [error, setError] = useState<Failure | null>(null);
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
    const f = form.current;
    if (!f) return;
    for (const el of f.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid");
    if (!error) return;
    for (const name of Object.keys(error.fields ?? {}))
      for (const el of f.querySelectorAll(`[name="${CSS.escape(name)}"]`)) el.setAttribute("aria-invalid", "true");
    alert.current?.focus();
    alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  function relock() {
    setUnlocked(false);
    setError(null);
  }

  function toggle() {
    if (unlocked) return relock();
    if (window.confirm(confirmText)) {
      setUnlocked(true);
      onUnlock?.();
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const result = await onSave(new FormData(e.currentTarget)).catch((): ActionResult => ({
      ok: false,
      error: NOT_SAVED,
    }));
    setSaving(false);
    if (result.ok) relock();
    else setError(result.error);
  }

  const details = error ? Object.values(error.fields ?? {}).filter((m) => m !== error.message) : [];
  return (
    <section className="rounded-xl border bg-card p-4" data-unlocked={unlocked}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {!closed && (
          <button
            type="button"
            role="switch"
            aria-checked={unlocked}
            aria-label={`Unlock ${title}`}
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
        <form ref={form} onSubmit={submit} className="flex flex-col gap-3">
          {fields}
          {error && (
            <div ref={alert} tabIndex={-1} role="alert" className="text-sm text-red-700">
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
          )}
          <div className="flex gap-2">
            <button
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-medium hover:bg-primary/90 text-white disabled:opacity-50"
            >
              {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              Save
            </button>
            <button
              type="button"
              onClick={relock}
              className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        view
      )}
    </section>
  );
}
