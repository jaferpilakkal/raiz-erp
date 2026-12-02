"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/actions/auth";
import { searchSiblingsAction, siblingVerdictAction } from "@/lib/actions/review";
import type { SiblingHit } from "@/lib/db/review";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { formatGrade } from "@/lib/format";
import { inputClass } from "./Field";

const tag = "rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap";

/**
 * Sibling verification (screen 5): the parent's claim, a search across every institution (five fields per row) and the
 * officer's verdict. The verdict names the chosen sibling by admission number, or none: checked by hand, for a sibling
 * not yet in the system (owner, 23 Nov 2026).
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
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Parent says: {claimText ? <b>{claimText}</b> : <span className="text-muted-foreground">no elder sibling.</span>}
      </p>
      {verdict && (
        <p
          data-testid="sibling-verdict"
          className={`rounded-lg px-3 py-2 font-medium ${verdict === "verified" ? "bg-status-ok-soft text-status-ok" : "bg-status-done-soft text-status-done"}`}
        >
          {verdict === "verified" ? "Verified" : "Not eligible"}
          {sibling
            ? `: ${sibling.fullName} (${sibling.admissionNo})`
            : verdict === "verified" && ": checked by hand, not in the system"}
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
            <Button variant="outline" disabled={pending}>
              Search
            </Button>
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
                    <label key={h.admissionNo} className="flex items-center justify-between gap-2 border-t py-2">
                      <span className="flex items-center gap-2.5">
                        <input type="radio" name="siblingAdmissionNo" value={h.admissionNo} />
                        <span>
                          {h.fullName}
                          <br />
                          <span className="text-xs text-muted-foreground">
                            {h.admissionNo} · {h.gradeName ? formatGrade(h.gradeName) : <Empty />} ·{" "}
                            {h.institutionName ?? <Empty />}
                          </span>
                        </span>
                      </span>
                      <span
                        className={`${tag} ${h.active ? "bg-status-ok-soft text-status-ok" : "bg-status-done-soft text-status-done"}`}
                      >
                        {h.active ? "Active" : "Not active"}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="text-muted-foreground">No student matches.</p>
              ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" name="verdict" value="verified" disabled={pending}>
                Verified: apply 10%
              </Button>
              <Button variant="outline" name="verdict" value="not_eligible" disabled={pending}>
                Not eligible
              </Button>
            </div>
          </form>
          {problem && (
            <p ref={alert} key={problem.at} tabIndex={-1} role="alert" className="font-medium text-destructive">
              {problem.message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Applies when the sibling joined Raiz <b>earlier</b> and is <b>active</b>; age is not checked. Not in the
            search? Choose <b>Verified</b> without picking anyone: it is recorded as checked by hand.
          </p>
        </>
      )}
    </div>
  );
}
