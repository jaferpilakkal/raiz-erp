"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/actions/auth";
import { searchSiblingsAction, siblingVerdictAction } from "@/lib/actions/review";
import type { SiblingHit } from "@/lib/db/review";
import { inputClass } from "./Field";

const tag = "rounded px-2 py-0.5 text-xs";

/**
 * Sibling verification (screen 5): the parent's claim, a search across every institution (five fields per row) and the
 * officer's verdict. The verdict names the chosen sibling by admission number.
 */
export function SiblingCheck({
  formId,
  claimText,
  verdict,
  sibling,
  closed,
}: {
  formId: string;
  claimText: string | null;
  verdict: "verified" | "not_eligible" | null;
  sibling: { fullName: string; admissionNo: string } | null;
  closed: boolean;
}) {
  const [hits, setHits] = useState<SiblingHit[] | null>(null);
  const [problem, setProblem] = useState<{ message: string; at: number } | null>(null);
  const [pending, start] = useTransition();
  const alert = useRef<HTMLParagraphElement>(null);

  useEffect(() => alert.current?.focus(), [problem]);

  const show = (r: ActionResult) => setProblem(r.ok ? null : { message: r.error.message, at: Date.now() });

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>Parent says: {claimText ? <b>{claimText}</b> : <span className="text-neutral-500">no elder sibling.</span>}</p>
      {verdict && (
        <p data-testid="sibling-verdict">
          {verdict === "verified" ? "Verified" : "Not eligible"}
          {sibling && `: ${sibling.fullName} (${sibling.admissionNo})`}
        </p>
      )}
      {!closed && (
        <>
          <form
            role="search"
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get("q") ?? "");
              start(async () => {
                const r = await searchSiblingsAction(q);
                if (r.ok) setHits(r.hits);
                show(r);
              });
            }}
          >
            <input
              name="q"
              type="search"
              aria-label="Search all institutions"
              placeholder="🔍 Search all institutions"
              className={`${inputClass} min-w-0 flex-1`}
            />
            <button
              disabled={pending}
              className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted disabled:opacity-50"
            >
              Search
            </button>
          </form>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
              start(async () => show(await siblingVerdictAction(formId, undefined, data)));
            }}
          >
            {hits &&
              (hits.length ? (
                <fieldset className="flex flex-col" data-testid="sibling-hits">
                  <legend className="sr-only">Choose the sibling</legend>
                  {hits.map((h) => (
                    <label key={h.admissionNo} className="flex items-center justify-between gap-2 border-t py-1">
                      <span className="flex items-center gap-2">
                        <input type="radio" name="siblingAdmissionNo" value={h.admissionNo} />
                        <span>
                          {h.fullName}
                          <br />
                          <span className="text-xs text-neutral-500">
                            {h.admissionNo} · {h.gradeName ?? "—"} · {h.institutionName ?? "—"}
                          </span>
                        </span>
                      </span>
                      <span className={`${tag} ${h.active ? "bg-green-100 text-green-900" : "bg-neutral-100"}`}>
                        {h.active ? "Active" : "Not active"}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="text-neutral-500">No student matches.</p>
              ))}
            <div className="flex flex-wrap gap-2">
              <button
                name="verdict"
                value="verified"
                disabled={pending}
                className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted disabled:opacity-50"
              >
                Verified: apply 10%
              </button>
              <button
                name="verdict"
                value="not_eligible"
                disabled={pending}
                className="rounded-lg border border-input bg-card px-3 py-1.5 font-medium hover:bg-muted disabled:opacity-50"
              >
                Not eligible
              </button>
            </div>
          </form>
          {problem && (
            <p ref={alert} key={problem.at} tabIndex={-1} role="alert" className="text-red-700">
              {problem.message}
            </p>
          )}
          <p className="text-xs text-neutral-500">
            Applies only when the sibling is <b>older</b> and <b>active</b>. Checked by hand at approval.
          </p>
        </>
      )}
    </div>
  );
}
