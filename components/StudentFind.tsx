"use client";

import Link from "next/link";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { LinkPending } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { TermBadge } from "@/components/ui/term-badge";
import { Money } from "@/components/ui/money";
import { EmptyState } from "@/components/ui/empty-state";
import { matchesStudent } from "@/lib/applications/find";
import { STATUS_LABEL } from "@/lib/applications/labels";
import type { TermState } from "@/lib/fees/terms";
import { formatClass, formatMoney } from "@/lib/format";

export type FindRow = {
  id: string;
  studentName: string;
  admissionNo: string;
  institutionName: string;
  grade: string; // "GRADE-4 · B"
  withdrawn: boolean;
  terms: { state: TermState }[];
  pending: number;
};

/**
 * F1's find box and table. The rows came from the server once; the box narrows them in the browser, so no query
 * leaves it (plan M11 decision 9). Suggestions open the student's fee page (F2).
 */
export function StudentFind({ rows, multi }: { rows: FindRow[]; multi: boolean }) {
  const [q, setQ] = useState("");
  const shown = rows.filter((r) => matchesStudent(q, { name: r.studentName, admissionNo: r.admissionNo }));
  return (
    <div className="grid min-w-0 gap-4">
      <div className="relative max-w-xl">
        <label htmlFor="find" className="mb-1 block text-sm font-medium">
          Find a student
        </label>
        <Input
          id="find"
          type="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name or admission no."
        />
        {q.trim() && (
          <ul
            aria-label="Suggestions"
            data-testid="suggestions"
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border bg-card shadow-md"
          >
            {shown.slice(0, 100).map((r) => (
              <li key={r.id} className="border-t first:border-t-0">
                <Link prefetch={false} href={`/fee-collection/${r.id}`} className="block px-3 py-2 hover:bg-muted">
                  <span className="font-medium">{r.studentName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {r.admissionNo} · {formatClass(r.grade)} ·{" "}
                    {r.pending ? `pending ${formatMoney(r.pending)}` : "nothing pending"}
                  </span>
                  <LinkPending />
                </Link>
              </li>
            ))}
            {!shown.length && (
              <li className="px-3 py-2">
                <EmptyState>No student matches.</EmptyState>
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="relative min-w-0 overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm [&_td]:px-2.5 [&_th]:px-2.5" data-testid="fee-students">
          <thead>
            <tr>
              <th>Student</th>
              <th>Adm. no.</th>
              {multi && <th>Institution</th>}
              <th>Grade · div.</th>
              <th>Term 1</th>
              <th>Term 2</th>
              <th>Term 3</th>
              <th className="text-right">Pending (AED)</th>
              <th>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="font-medium">
                  {r.studentName} {r.withdrawn && <Badge role={STATUS_ROLE.withdrawn}>{STATUS_LABEL.withdrawn}</Badge>}
                </td>
                <td className="whitespace-nowrap">{r.admissionNo}</td>
                {multi && <td>{r.institutionName}</td>}
                <td className="whitespace-nowrap">{formatClass(r.grade)}</td>
                {r.terms.map((t, i) => (
                  <td key={i}>
                    <TermBadge state={t.state} />
                  </td>
                ))}
                <td className="text-right font-medium">
                  <Money value={r.pending} bare />
                </td>
                <td>
                  <Link
                    prefetch={false}
                    href={`/fee-collection/${r.id}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    aria-label={`Open ${r.studentName}`}
                  >
                    Open
                    <LinkPending />
                  </Link>
                </td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={multi ? 9 : 8}>
                  <EmptyState centered>No students match.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
