"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { ActionForm } from "@/components/ActionForm";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Radio } from "@/components/ui/radio";
import { addChildAction } from "@/lib/actions/families";
import { searchSiblingsAction } from "@/lib/actions/review";
import type { SiblingHit } from "@/lib/db/review";
import { formatGrade } from "@/lib/format";

/** "Add a child" (gap 4): the sibling search, its five facts and no more, then the move. */
export function AddChild({ familyId }: { familyId: string }) {
  const [hits, setHits] = useState<SiblingHit[] | null>(null);
  const [, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="flex flex-col gap-3 text-sm">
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
                const r = await searchSiblingsAction(q);
                if (box.value.trim() === q) setHits(r.ok ? r.hits : []); // else the newer search answers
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
            aria-label="Name or admission number"
            placeholder="Name or admission number"
            className="w-full pl-9" // design-scale: allow room for the search icon
          />
        </span>
      </form>
      {hits?.length === 0 && <EmptyState>No student matches.</EmptyState>}
      {!!hits?.length && (
        <ActionForm
          action={addChildAction.bind(null, familyId)}
          submit="Add to this family"
          primary
          keeps
          className="flex flex-col items-start gap-3"
        >
          <fieldset className="flex w-full flex-col">
            <legend className="sr-only">Choose the child</legend>
            {hits.map((h) => (
              <label key={h.admissionNo} className="flex items-center gap-3 border-t py-2">
                <Radio name="admissionNo" value={h.admissionNo} required />
                <span>
                  {h.fullName}
                  <br />
                  <MetaList>
                    {h.admissionNo}
                    {h.gradeName && formatGrade(h.gradeName)}
                    {h.institutionName && <InstitutionName name={h.institutionName} tone={h.institutionTone!} />}
                    {!h.active && "Not active"}
                  </MetaList>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted-foreground">
            The child moves into this family with their record. A family left with no child loses its login.
          </p>
        </ActionForm>
      )}
    </div>
  );
}
