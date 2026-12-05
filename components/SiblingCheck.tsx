"use client";

import { MetaList } from "@/components/ui/meta-list";
import { Search, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Radio } from "@/components/ui/radio";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/actions/auth";
import { searchSiblingsAction, siblingVerdictAction } from "@/lib/actions/review";
import type { SiblingHit } from "@/lib/db/review";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/Disclosure";
import { Empty } from "@/components/ui/empty";
import { CHECK_ROLE } from "@/components/ui/status-roles";
import { EmptyState } from "@/components/ui/empty-state";
import { formatGrade } from "@/lib/format";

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
  claimed = claimText != null,
}: {
  formId: string;
  claimText: string | null;
  verdict: "verified" | "not_eligible" | null;
  sibling: { fullName: string; admissionNo: string } | null;
  closed: boolean;
  /** Whether the parent's form names an elder sibling (default: there is claim text). */
  claimed?: boolean;
}) {
  const [hits, setHits] = useState<SiblingHit[] | null>(null);
  const [problem, setProblem] = useState<{ message: string; at: number } | null>(null);
  const [pending, start] = useTransition();
  const alert = useRef<HTMLDivElement>(null);

  useEffect(() => alert.current?.focus(), [problem]);

  const show = (r: ActionResult) => setProblem(r.ok ? null : { message: r.error.message, at: Date.now() });

  const body = (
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
        <span className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            name="q"
            type="search"
            aria-label="Search all institutions"
            placeholder="Search all institutions"
            className="w-full pl-9" // design-scale: allow room for the search icon
          />
        </span>
        <Button variant="secondary" disabled={pending} className="self-center">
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
                  <span className="flex items-center gap-3">
                    <Radio name="siblingAdmissionNo" value={h.admissionNo} />
                    <span>
                      {h.fullName}
                      <br />
                      <MetaList>
                        {h.admissionNo}
                        {h.gradeName ? formatGrade(h.gradeName) : <Empty />}
                        {h.institutionName ?? <Empty />}
                      </MetaList>
                    </span>
                  </span>
                  <Badge role={h.active ? CHECK_ROLE.Active : CHECK_ROLE["Not active"]}>
                    {h.active ? "Active" : "Not active"}
                  </Badge>
                </label>
              ))}
            </fieldset>
          ) : (
            <EmptyState>
              No student matches. Not in the search? Choose <b>Verified</b> without picking anyone: it is recorded as
              checked by hand.
            </EmptyState>
          ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" name="verdict" value="verified" disabled={pending}>
            Verified: apply 10%
          </Button>
          <Button variant="secondary" name="verdict" value="not_eligible" disabled={pending}>
            Not eligible
          </Button>
        </div>
      </form>
      {problem && (
        <Alert ref={alert} key={problem.at} tone="danger" refusal className="font-medium">
          {problem.message}
        </Alert>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Parent says: {claimText ? <b>{claimText}</b> : <span className="text-muted-foreground">no elder sibling.</span>}
      </p>
      {verdict && (
        <div className="flex flex-col gap-1">
          {/* the badge holds the verdict word only, so a long name after it wraps at 375 px */}
          <p data-testid="sibling-verdict" className="text-xs">
            <Badge role={verdict === "verified" ? "success" : "neutral"}>
              {verdict === "verified" ? "Verified" : "Not eligible"}
            </Badge>
            {sibling
              ? `: ${sibling.fullName} (${sibling.admissionNo})`
              : verdict === "verified" && ": checked by hand, not in the system"}
          </p>
          {((verdict === "verified" && !claimed) || (verdict === "not_eligible" && claimed)) && (
            <p data-testid="sibling-mismatch" className="flex items-center gap-2 text-xs text-muted-foreground">
              <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
              The parent&apos;s form says otherwise: check before approving
            </p>
          )}
        </div>
      )}
      {!closed &&
        (verdict ? (
          <Disclosure label="Check again" panelClassName="mt-3 flex flex-col gap-3">
            {body}
          </Disclosure>
        ) : (
          body
        ))}
    </div>
  );
}
