import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { activityLog, REASON_LABEL } from "@/lib/db/review";
import { formatDateTime } from "@/lib/format";
import { ReviewHeader } from "../header";
import { loadReview } from "../load";

/** Activity log tab: the form's change_log, its fee changes and letter versions, oldest first, From and To (ADR-004). */
export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { review } = await loadReview(id);
  const entries = await activityLog(review.id);
  return (
    <Page template="record" className="grid gap-4">
      <ReviewHeader review={review} showContinue={false} />
      <ol className="grid gap-3 text-sm" data-testid="activity">
        {entries.map((e, i) => (
          <li key={i} className="rounded-lg border bg-card px-4 py-4">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">
                {e.title ?? REASON_LABEL[e.reason ?? ""] ?? (e.action === "insert" ? "Created" : "Changed")}
              </span>
              <MetaList>
                {e.actorName ?? (e.reason === "public_form" ? "Parent (public form)" : "System")}
                {formatDateTime(e.at)}
              </MetaList>
            </div>
            {e.changes.length > 0 && (
              <ul className="mt-3 grid gap-2 border-t py-3">
                {e.changes.map((c) => (
                  <li key={c.label}>
                    <div className="font-medium">{c.label}</div>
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
    </Page>
  );
}
