"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LinkPending } from "@/components/LinkPending";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { samePeopleAction } from "@/lib/actions/hr";
import type { Same } from "@/lib/db/hr/staff";

/**
 * Who Raiz knows already (H4): asked each time a field of the form it stands in is left, and again on saving. A same
 * name or phone may be passed with "Save anyway"; an Emirates ID or email in use is refused by the save.
 */
export function SamePeople({ institutionId }: { institutionId: string }) {
  const [found, setFound] = useState<Same[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    let asked = "";
    const ask = async (again: boolean) => {
      const data = new FormData(form);
      const of = (name: string) => String(data.get(name) ?? "").trim();
      const typed = { institutionId, name: of("fullName"), emiratesId: of("emiratesId"), email: of("email"), phone: of("mobile") }; // prettier-ignore
      const key = JSON.stringify(typed);
      if (key === asked && !again) return;
      asked = key;
      const people = await samePeopleAction(typed);
      if (key === asked) setFound(people);
    };
    const left = () => void ask(false);
    const saved = () => void ask(true);
    form.addEventListener("focusout", left);
    form.addEventListener("submit", saved);
    return () => {
      form.removeEventListener("focusout", left);
      form.removeEventListener("submit", saved);
    };
  }, [institutionId]);
  const inUse = found.some((p) => p.same.includes("Emirates ID") || p.same.includes("email"));
  return (
    <div ref={box} aria-live="polite" data-testid="same-people">
      {found.length > 0 && (
        <Alert tone="warning">
          <ul className="grid gap-2">
            {found.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  <span className="font-semibold">{p.name}</span>
                  {` · ${p.where} · Same ${p.same.join(", ")}`}
                </span>
                {p.href && (
                  <Link href={p.href} className={buttonVariants({ variant: "secondary" })}>
                    {p.href.startsWith("/hr/staff/new") ? "Start an employment here" : "Open the profile"}
                    <LinkPending />
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {!inUse && (
            <Checkbox
              key={found.map((p) => p.id).join()}
              name="anyway"
              label="Save anyway"
              className="mt-2 font-semibold"
            />
          )}
        </Alert>
      )}
    </div>
  );
}
