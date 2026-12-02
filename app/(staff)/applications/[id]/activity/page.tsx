import { Page } from "@/components/ui/page";
import { activityLog, REASON_LABEL } from "@/lib/db/review";
import { formatDateTime } from "@/lib/format";
import { ReviewHeader } from "../header";
import { loadReview } from "../load";

/** Activity log tab: the form's change_log, its fee changes and letter versions, oldest first, old → new (ADR-004). */
export default async function ActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { review } = await loadReview(id);
  const entries = await activityLog(review.id);
  return (
    <Page template="record" className="grid gap-4">
      <ReviewHeader review={review} showContinue={false} />
      <ol className="grid gap-3 text-sm" data-testid="activity">
        {entries.map((e, i) => (
          <li key={i} className="rounded-xl border bg-card px-5 py-4">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">
                {e.title ?? REASON_LABEL[e.reason ?? ""] ?? (e.action === "insert" ? "Created" : "Changed")}
              </span>
              <span className="text-muted-foreground">
                {e.actorName ?? (e.reason === "public_form" ? "Parent (public form)" : "System")} ·{" "}
                {formatDateTime(e.at)}
              </span>
            </div>
            {e.changes.length > 0 && (
              <ul className="mt-2.5 grid gap-1 border-t pt-2.5">
                {e.changes.map((c) => (
                  <li key={c.label}>
                    <span className="text-muted-foreground">{c.label}:</span>{" "}
                    <s className="text-muted-foreground">{c.from}</s> → {c.to}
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
