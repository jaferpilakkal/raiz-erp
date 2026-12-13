"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { AdmissionForm } from "@/components/AdmissionForm";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { draftValues, forgetDraft, forgetSentDraft, readDraft, saveDraft } from "@/lib/applications/draft";

const never = () => () => {};

/**
 * Screen 3 as a parent sees it. The typed answers are kept on this phone or computer until the form is sent (the owner,
 * 13 Dec 2026), so a call or a closed page loses nothing; the photo and the documents are not kept.
 */
export function ParentForm(props: Pick<ComponentProps<typeof AdmissionForm>, "action" | "options">) {
  // the server cannot know what this device keeps, so it is read after the page has come alive
  const here = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const kept = useMemo(() => (here ? readDraft() : undefined), [here]);
  const [startAgain, setStartAgain] = useState(false);
  const answers = startAgain ? undefined : kept;
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    const form = box.current?.querySelector("form");
    if (form) saveDraft(draftValues(new FormData(form)));
  };
  // a moment later, so a choice that fills another box (institution, program) is kept with it
  const keep = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 300);
  };

  // a page closed or reloaded within that moment keeps the last answer too
  useEffect(() => {
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      clearTimeout(timer.current);
    };
  }, []);

  return (
    <div ref={box} onChange={keep} className="group">
      {answers && (
        <Alert
          tone="info"
          testId="draft"
          className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 group-has-data-review:hidden"
        >
          <p>Your earlier answers are filled in. Choose the photo and the documents again.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              clearTimeout(timer.current);
              timer.current = undefined;
              forgetDraft();
              setStartAgain(true);
            }}
          >
            Start again
          </Button>
        </Alert>
      )}
      {/* the form reads its first answers once, so it starts anew when they come or go */}
      <AdmissionForm key={answers ? "kept" : startAgain ? "again" : "new"} parent initial={answers} {...props} />
    </div>
  );
}

/** On the page that says the form was received: this device no longer needs the answers. */
export function ForgetDraft({ reference }: { reference: string }) {
  useEffect(() => forgetSentDraft(reference), [reference]);
  return null;
}
