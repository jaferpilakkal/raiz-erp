"use client";

import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { allocateAction } from "@/lib/actions/divisions";

/**
 * The bulk bar of Allocation (13e.4): "Move selected to" a division of the grade chosen, then Allocate. The ticked rows
 * join the form by its id. The toast says how many and links the chosen division's record (its roll and card prints).
 */
export function BulkAllocate({
  id,
  institutionId,
  gradeId,
  year,
  children,
}: {
  id: string;
  institutionId: string;
  gradeId: string;
  year?: string;
  children: ReactNode;
}) {
  return (
    <ActionForm
      id={id}
      action={allocateAction}
      submit="Allocate"
      primary
      toastLink={(form) => {
        const division = form.get("divisionId");
        if (typeof division !== "string" || !division) return undefined;
        const q = new URLSearchParams({ institution: institutionId, grade: gradeId, division, ...(year && { year }) });
        return { href: `/divisions?${q}#division`, label: "Open division" };
      }}
    >
      {children}
    </ActionForm>
  );
}
