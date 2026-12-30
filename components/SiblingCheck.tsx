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
import { InstitutionName } from "@/components/ui/institution-name";
import { formatGrade } from "@/lib/format";

/** The parent decides which it is (the owner, 30 Dec 2026). The other family's address is not shown: it may be the other school's. */
export function SiblingEmailNote() {
  return (
    <Alert tone="warning">
      This form&apos;s email is not the one the sibling&apos;s family signs in with. Ask the parent. For one login for
      all the children, correct Email under Student on Details. To keep two logins, approve the form as it is.
    </Alert>
  );
}

/**
 * Sibling verification (screen 5): the parent's claim, a search across every institution (five fields per row) and the
 * officer's verdict. The verdict names the chosen sibling by admission number, or none: checked by hand, for a sibling
 * not yet in the system (owner, 23 Nov 2026).
 */
export function SiblingCheck({
  formId,
  academicYearId,
  claimText,
  verdict,
  sibling,
  closed,
  claimed = claimText != null,
  emailDiffers = false,
}: {
  formId: string;
  /** The form's school year: a hit is "Active" when it has a place in it. */
  academicYearId: string;
  claimText: string | null;
  verdict: "verified" | "not_eligible" | null;
  sibling: { fullName: string; admissionNo: string } | null;
  closed: boolean;
  /** Whether the parent's form names an elder sibling (default: there is claim text). */
  claimed?: boolean;
  /** The sibling's family signs in with another email (`siblingEmail`). */
  emailDiffers?: boolean;
}) {
  const [hits, setHits] = useState<SiblingHit[] | null>(null);
  const [problem, setProblem] = useState<{ message: string; at: number } | null>(null);
  const [pending, start] = useTransition();
  const alert = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => alert.current?.focus(), [problem]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (r: ActionResult) => setProblem(r.ok ? null : { message: r.error.message, at: Date.now() });

  const body = (
    <>
      {/* lists as it is typed (the owner, 12 Dec 2026), from the two characters the search needs */}
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        onChange={(e) => {
          const box = e.target as HTMLElement as HTMLInputElement;
          const q = box.value.trim();
          clearTimeout(timer.current);
          if (q.length < 2) return setHits(null);
          timer.current = setTimeout(
            () =>
              start(async () => {
                const r = await searchSiblingsAction(q, academicYearId);
                if (box.value.trim() !== q) return; // typed on since: the newer search answers
                if (r.ok) setHits(r.hits);
                show(r);
              }),
            300,
          );
        }}
      >
        <span className="relative block">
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
                        {h.institutionName ? (
                          <InstitutionName name={h.institutionName} tone={h.institutionTone!} />
                        ) : (
                          <Empty />
                        )}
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
        <Alert ref={alert} key={problem.at} tone="danger" refusal className="font-semibold">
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
      {emailDiffers && <SiblingEmailNote />}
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
