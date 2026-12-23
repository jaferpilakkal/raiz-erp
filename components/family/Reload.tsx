"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

/**
 * A form's choices read the page again from the URL, as the coordinator's windows do, so the fee sentence is always the
 * server's; what is typed in the form stays.
 */
export function Reload({
  base,
  names,
  sentence,
  children,
}: {
  /** The URL the choices are added to, with its query. */
  base: string;
  names: string[];
  sentence: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div
      className="grid gap-4"
      onChange={(e) => {
        const field = e.target as HTMLInputElement;
        if (!names.includes(field.name)) return;
        const data = new FormData(field.form!);
        const q = new URLSearchParams();
        for (const name of names) for (const v of data.getAll(name)) q.append(name, String(v));
        start(() => router.replace(`${base}&${q}`, { scroll: false }));
      }}
    >
      {children}
      <p role="status" className="rounded-md border border-border bg-accent px-3 py-2 font-semibold">
        {pending ? "Working out the fee…" : sentence}
      </p>
    </div>
  );
}
