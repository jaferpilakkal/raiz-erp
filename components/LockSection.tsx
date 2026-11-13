"use client";

import { useEffect, useState, type ReactNode } from "react";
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
};

/** Every saved section is a read-only record behind a small unlabelled lock switch. Relocks on save, cancel or leaving. */
export function LockSection({
  title,
  view,
  fields,
  onSave,
  onUnlock,
  confirmText = "Unlock this section? Changes are recorded with your name.",
}: Props) {
  const [unlocked, setUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // leaving the page relocks (component unmounts); also relock if the tab is hidden for navigation
  useEffect(() => () => setUnlocked(false), []);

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
    const result = await onSave(new FormData(e.currentTarget));
    setSaving(false);
    if (result.ok) relock();
    else setError(result.error.message);
  }

  return (
    <section className="rounded border p-4" data-unlocked={unlocked}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-medium">{title}</h2>
        <button
          type="button"
          role="switch"
          aria-checked={unlocked}
          aria-label="Lock"
          onClick={toggle}
          className="rounded border px-2 py-1 text-sm"
        >
          {unlocked ? "🔓" : "🔒"}
        </button>
      </div>
      {unlocked ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          {fields}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button disabled={saving} className="rounded bg-black px-3 py-1 text-white disabled:opacity-50">
              Save
            </button>
            <button type="button" onClick={relock} className="rounded border px-3 py-1">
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
