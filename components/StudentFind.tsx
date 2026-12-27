"use client";

import { MetaList } from "@/components/ui/meta-list";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { ReloadOnChange } from "@/components/ReloadOnChange";
import { Badge } from "@/components/ui/badge";
import { EmptyList, EmptyState } from "@/components/ui/empty-state";
import { FilterBar, type Applied } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { ROW_LINK, Table, type Column } from "@/components/ui/table";
import { TermBadge } from "@/components/ui/term-badge";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { matchesStudent } from "@/lib/applications/find";
import { STATUS_LABEL } from "@/lib/applications/labels";
import type { TermState } from "@/lib/fees/terms";
import { formatClass, formatMoney } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { InstitutionName } from "@/components/ui/institution-name";

export type FindRow = {
  id: string;
  /** In the open payment tab: the rows listed while nothing is typed. */
  inTab: boolean;
  studentName: string;
  admissionNo: string;
  institutionName: string;
  grade: string; // "GRADE-4 · B"
  withdrawn: boolean;
  terms: { state: TermState }[];
  pending: number;
  /** With `remind`: the parents have no address on file, so the row cannot be ticked. */
  noEmail?: boolean;
};

/**
 * F1's header, filter bar (the find box first, then the server's filters), payment tabs and table. The rows came from
 * the server once; the box narrows them in the browser, so no query leaves it (plan M11 decision 9). It looks in every
 * tab, whichever is open, and opening a tab ends the search (the owner, 12 Dec 2026). Suggestions open the student's
 * fee page (F2), and so does the name in each row.
 */
/** "Pending" → "pending", "Due to Oct" → "due to Oct": the column's name inside a sentence. */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** Arriving and typing: the cursor waits in the box, but not where that brings up a phone's keyboard. */
const arrive = (box: HTMLInputElement | null) => {
  if (box && !matchMedia("(pointer: coarse)").matches) box.focus({ preventScroll: true });
};

export function StudentFind({
  actions,
  rows,
  multi,
  amountLabel = "Pending",
  filters,
  applied,
  clearHref,
  none,
  tabs,
  remind,
  earlier,
}: {
  actions: ReactNode;
  /** Every student under the filters, in whichever payment tab. */
  rows: FindRow[];
  multi: boolean;
  /** The amount column's name: "Pending", or with a month "Due to Oct" (ADR-041). */
  amountLabel?: string;
  filters: ReactNode;
  applied: Applied[];
  clearHref: string;
  /** What an empty tab means, when no filter is the reason. */
  none: string;
  /** The payment tabs, "All" last. */
  tabs: TabItem[];
  /** The Pending tab's "Send fee reminder" form (id `remind`): the rows then carry its tick boxes. */
  remind?: ReactNode;
  /** The line on top about the years before this one (Y11). */
  earlier?: ReactNode;
}) {
  const [q, setQ] = useState("");
  const searching = q.trim() !== "";
  const shown = rows.filter((r) =>
    searching ? matchesStudent(q, { name: r.studentName, admissionNo: r.admissionNo }) : r.inTab,
  );
  const columns: Column<FindRow>[] = [
    {
      key: "student",
      header: "Student",
      cell: (r) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap max-md:flex-wrap max-md:gap-y-1 max-md:whitespace-normal">
          <Link prefetch={false} href={`/fee-collection/${r.id}`} className={ROW_LINK}>
            {r.studentName}
            <LinkPending />
          </Link>
          {r.withdrawn && <Badge role={STATUS_ROLE.withdrawn}>{STATUS_LABEL.withdrawn}</Badge>}
        </span>
      ),
    },
    {
      key: "adm",
      header: "Adm. no.",
      phone: "line",
      cell: (r) => <span className="whitespace-nowrap">{r.admissionNo}</span>,
    },
    ...(multi
      ? [
          {
            key: "inst",
            header: "Institution",
            phone: "line" as const,
            cell: (r: FindRow) => <InstitutionName name={r.institutionName} />,
          },
        ]
      : []),
    {
      key: "grade",
      header: "Grade, div.",
      phone: "line",
      cell: (r) => <span className="whitespace-nowrap">{formatClass(r.grade)}</span>,
    },
    ...[0, 1, 2].map((i) => ({
      key: `t${i + 1}`,
      header: `Term ${i + 1}`,
      type: "status" as const,
      phone: "tile" as const,
      cell: (r: FindRow) => <TermBadge state={r.terms[i].state} />,
    })),
    { key: "pending", header: amountLabel, phone: "end", type: "money", cell: (r) => r.pending },
  ];
  const find = (
    <div className="grid min-w-0 gap-1 text-sm max-md:flex-1 md:w-64">
      <label htmlFor="find" className="font-semibold">
        <span>Find a student</span>
      </label>
      <div className="relative">
        <Input
          id="find"
          type="search"
          autoComplete="off"
          ref={arrive}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name or admission no."
        />
        {searching && (
          <ul
            aria-label="Suggestions"
            data-testid="suggestions"
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border bg-card shadow-[var(--shadow-menu)]" // design-scale: allow the suggestions float
          >
            {shown.slice(0, 100).map((r) => (
              <li key={r.id} className="border-t first:border-t-0">
                <Link prefetch={false} href={`/fee-collection/${r.id}`} className="block px-3 py-2 hover:bg-muted">
                  <span className="font-semibold">{r.studentName}</span>
                  <MetaList>
                    {r.admissionNo}
                    {formatClass(r.grade)}
                    {r.pending
                      ? `${inSentence(amountLabel)} ${formatMoney(r.pending)}`
                      : `nothing ${inSentence(amountLabel)}`}
                  </MetaList>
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
    </div>
  );
  return (
    <div className="grid min-w-0 gap-4">
      <PageHeader title="Fee accounts" count={shown.length} actions={actions} />
      {earlier}
      <ReloadOnChange>
        <FilterBar label="Fee accounts" applied={applied} clearHref={clearHref} align="end" search={find} searchFirst>
          {filters}
        </FilterBar>
      </ReloadOnChange>
      <div onClick={(e) => (e.target as Element).closest("a") && setQ("")}>
        <Tabs label="Payment" items={tabs.map((t) => ({ ...t, current: searching ? t === tabs.at(-1) : t.current }))} />
      </div>
      <ScrollBox className="min-w-0 overflow-x-auto" data-testid="fee-students">
        <Table
          showCount
          label="Fee accounts"
          phone="cards"
          columns={columns}
          rows={shown}
          rowId={(r) => r.id}
          person={(r) => r.studentName}
          rowLabel={(r) => r.studentName}
          select={
            remind
              ? {
                  form: "remind",
                  name: (r) => `remind.${r.id}`,
                  allLabel: "Select every student shown",
                  blocked: (r) => (!r.inTab ? "Not on the Pending tab" : r.noEmail ? "No email on file" : null),
                }
              : undefined
          }
          bulk={remind}
          empty={
            searching ? (
              <EmptyState centered>No student matches this search.</EmptyState>
            ) : (
              <EmptyList what="students" none={none} applied={applied} clearHref={clearHref} />
            )
          }
        />
      </ScrollBox>
    </div>
  );
}
