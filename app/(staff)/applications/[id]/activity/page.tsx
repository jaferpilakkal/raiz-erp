import Link from "next/link";
import { ONLINE_TAKER } from "@/lib/documents/receipt";
import { LinkPending } from "@/components/LinkPending";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { activityLog, REASON_LABEL, SHORT_ACTIVITY } from "@/lib/db/review";
import { formatDateTime } from "@/lib/format";
import { ReviewHeader } from "../header";
import { loadReview } from "../load";

/**
 * Activity tab: the form's change_log, its fee changes and letter versions, oldest first, From and To (ADR-004). The
 * latest five show, then "Show full activity" loads the rest (the owner, 8 Dec 2026).
 */
export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ activity?: string }>;
}) {
  const { id } = await params;
  const { review } = await loadReview(id);
  const log = await activityLog(review.id);
  const full = (await searchParams).activity === "all" || log.length <= SHORT_ACTIVITY;
  const entries = full ? log : log.slice(-SHORT_ACTIVITY);
  return (
    <Page template="record" className="grid gap-4">
      <ReviewHeader review={review} />
      <ol data-surface="" className="divide-y text-sm max-md:divide-y-0" data-testid="activity">
        {entries.map((e, i) => (
          <li
            key={i}
            className="py-3 first:pt-0 max-md:relative max-md:border-l-2 max-md:border-border max-md:py-0 max-md:pb-6 max-md:pl-5 max-md:before:absolute max-md:before:top-1 max-md:before:-left-2 max-md:before:size-3 max-md:before:rounded-full max-md:before:bg-primary max-md:last:border-transparent max-md:last:pb-0"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">
                {e.title ?? REASON_LABEL[e.reason ?? ""] ?? (e.action === "insert" ? "Created" : "Changed")}
              </span>
              <MetaList>
                {e.actorName ??
                  (e.reason === "public_form"
                    ? "Parent (public form)"
                    : e.reason === "nomod"
                      ? ONLINE_TAKER
                      : "System")}
                {formatDateTime(e.at)}
              </MetaList>
            </div>
            {e.changes.length > 0 && (
              <ul className="mt-2 grid gap-2">
                {e.changes.map((c) => (
                  <li key={c.label}>
                    <div>{c.label}</div>
                    <dl className="mt-1 grid grid-cols-[3rem_1fr] gap-x-3 gap-y-1">
                      <dt className="text-muted-foreground">From</dt>
                      <dd className="text-muted-foreground">{c.from}</dd>
                      <dt className="text-muted-foreground">To</dt>
                      <dd>{c.to}</dd>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {!full && (
        <Link href="?activity=all" scroll={false} className="justify-self-start text-sm font-semibold underline">
          Show full activity
          <LinkPending />
        </Link>
      )}
    </Page>
  );
}
