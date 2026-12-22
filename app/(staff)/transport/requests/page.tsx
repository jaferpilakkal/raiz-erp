import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { LinkPending } from "@/components/LinkPending";
import { AcceptWindow, DeclineWindow } from "@/components/transport/RequestWindows";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { Table, type Column } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { transportRequests, type TransportRequestRow } from "@/lib/db/transport/requests";
import { billedMonths, bitsOf } from "@/lib/fees/terms";
import { today } from "@/lib/db/applications";
import { monthWords } from "@/lib/transport/months";

const ASKS = { start: "Start", stop: "Stop", skip: "Skip" } as const;
const OUTCOME = {
  accepted: { role: "success", label: "Accepted" },
  declined: { role: "danger", label: "Declined" },
  closed: { role: "neutral", label: "Closed" },
  taken_back: { role: "neutral", label: "Taken back" },
} as const;

/** "from November" for every billed month from one on, else the months by name. */
function fromText(r: TransportRequestRow) {
  const billed = bitsOf(billedMonths(r.year.termMonths));
  const first = bitsOf(r.months)[0]!;
  const rest = billed.filter((b) => b >= first).reduce((m, b) => m | (1 << b), 0);
  return r.months === rest ? `from ${monthWords(1 << first, r.year)}` : monthWords(r.months, r.year);
}

const details = (r: TransportRequestRow) => {
  if (r.kind === "start") return `${r.areaName}, ${r.pickupPoint}, ${fromText(r)}`;
  if (r.kind === "skip") return monthWords(r.months, r.year);
  const text = fromText(r);
  return `${text[0]!.toUpperCase()}${text.slice(1)}`;
};

/** R8, Requests: what parents ask about one institution's buses. */
export default async function TransportRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const param = (name: string) => (typeof sp[name] === "string" ? sp[name] : undefined);
  const scope = await hrScope(user, param("institution"), ["transport.manage"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const { waiting, answered } = await transportRequests(one.id);
  const done = param("tab") === "answered";

  const here = `/transport/requests?institution=${one.id}`;
  const asked = (name: "accept" | "decline") => (done ? undefined : waiting.find((r) => r.id === param(name)));
  const accepting = asked("accept");
  const declining = asked("decline");

  const answer = (r: TransportRequestRow, className: string) => (
    <div className={`flex items-center gap-2 ${className}`}>
      {(["accept", "decline"] as const).map((name) => (
        <Link
          key={name}
          prefetch={false}
          scroll={false}
          href={`${here}&${name}=${r.id}`}
          aria-label={`${name === "accept" ? "Accept" : "Decline"} the request of ${r.name}`}
          className={buttonVariants({ variant: name === "accept" ? "primary" : "secondary", size: "sm" })}
        >
          {name === "accept" ? "Accept" : "Decline"}
          <LinkPending />
        </Link>
      ))}
    </div>
  );

  const columns: Column<TransportRequestRow>[] = [
    { key: "name", header: "Student", cell: (r) => <strong>{r.name}</strong> },
    { key: "asks", header: "Asks to", cell: (r) => ASKS[r.kind] },
    {
      key: "details",
      header: "Details",
      cell: (r) => (
        <>
          {details(r)}
          {r.note && <span className="block text-muted-foreground">“{r.note}”</span>}
        </>
      ),
    },
    { key: "sent", header: "Sent", type: "date", cell: (r) => <DateText value={today(r.askedAt)} /> },
    done
      ? {
          key: "answer",
          header: "Answer",
          type: "status",
          cell: (r) => (
            <div className="grid justify-items-start gap-1">
              <Badge role={OUTCOME[r.outcome!].role}>{OUTCOME[r.outcome!].label}</Badge>
              {r.answerReason && <span className="text-muted-foreground">{r.answerReason}</span>}
            </div>
          ),
        }
      : { key: "answer", header: "", type: "actions", cell: (r) => answer(r, "justify-end max-sm:hidden") },
  ];

  return (
    <Page template="list" className="grid gap-4">
      <div>
        <BooksHeader
          title="Requests"
          count={waiting.length}
          all={all}
          one={one}
          keep={done ? { tab: "answered" } : {}}
        />
        <Tabs
          label="Requests"
          items={[
            { href: here, label: "To answer", current: !done },
            { href: `${here}&tab=answered`, label: "Answered", current: done },
          ]}
        />
      </div>
      <Table
        label={done ? "Answered requests" : "Requests to answer"}
        testId="transport-requests"
        rows={done ? answered : waiting}
        rowId={(r) => r.id}
        columns={columns}
        // on a phone the last column is out of sight, so the two answers stand under their request
        rowAfter={
          done
            ? undefined
            : (r) => (
                <tr className="border-b border-border sm:hidden">
                  <td colSpan={columns.length} className="px-3 py-2">
                    {answer(r, "")}
                  </td>
                </tr>
              )
        }
        empty={
          <EmptyState centered>
            {done
              ? "No request has been answered yet."
              : "No request is waiting. Parents will send them from their own login, which comes with the Parents portal."}
          </EmptyState>
        }
      />
      {accepting && <AcceptWindow request={accepting} closeHref={here} />}
      {declining && <DeclineWindow request={declining} closeHref={here} />}
    </Page>
  );
}
