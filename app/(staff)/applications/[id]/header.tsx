import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { NavTabs } from "@/components/NavTabs";
import { ReasonAction } from "@/components/ReasonAction";
import { infoReceivedAction, rejectAction, requestInfoAction } from "@/lib/actions/review";
import { StatusBadge } from "@/components/StatusBadge";
import type { Review } from "@/lib/db/review";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";

const pill = "rounded bg-neutral-100 px-2 py-0.5 text-xs";

/**
 * Screens 5 and 6's top bar and tabs: who, where, status, and the workflow buttons (ordinary buttons, not behind the
 * switch). `actions` replaces the Details tab's buttons, as screen 6 draws "← Details" and "Approve" instead.
 */
export function ReviewHeader({
  review: r,
  showContinue = false,
  actions,
}: {
  review: Review;
  showContinue?: boolean;
  actions?: ReactNode;
}) {
  const open = OPEN_STATUSES.includes(r.status);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2" data-testid="review-top">
        <h1 className="text-xl font-semibold">{r.studentName}</h1>
        <span className={pill}>{r.institutionName}</span>
        <span className={pill}>{r.admissionType === "new" ? "New admission" : "Re-registration"}</span>
        <StatusBadge status={r.listStatus} testId="review-status" />
        <div className="flex flex-1 flex-wrap justify-end gap-2">
          {actions ?? (
            <>
              {r.status === "submitted" && (
                <ReasonAction
                  label="Request info"
                  prompt="What is missing?"
                  name="note"
                  action={requestInfoAction.bind(null, r.id)}
                />
              )}
              {r.status === "needs_info" && (
                <ActionForm action={infoReceivedAction.bind(null, r.id)} submit="Info received" />
              )}
              {open && (
                <ReasonAction label="Reject" prompt="Reason" name="reason" action={rejectAction.bind(null, r.id)} />
              )}
              {open && showContinue && (
                <button
                  form="officer-confirm"
                  className="rounded-lg bg-primary px-3 py-1.5 font-medium hover:bg-primary/90 text-sm text-white"
                >
                  Continue to fees →
                </button>
              )}
              {/* once confirmed; before that, Continue on the Details tab is the way on */}
              {open && !showContinue && r.admissionNo && (
                <Link
                  prefetch={false}
                  href={`/applications/${r.id}/fees`}
                  className="rounded-lg bg-primary px-3 py-1.5 font-medium hover:bg-primary/90 text-sm text-white"
                >
                  Continue to fees →
                  <LinkPending />
                </Link>
              )}
            </>
          )}
        </div>
      </div>
      {r.status === "needs_info" && r.needsInfoNote && (
        <p className="rounded border border-yellow-300 bg-yellow-50 p-2 text-sm">Info requested: {r.needsInfoNote}</p>
      )}
      {r.status === "rejected" && r.rejectionReason && (
        <p className="rounded border border-red-300 bg-red-50 p-2 text-sm">Rejected: {r.rejectionReason}</p>
      )}
      <NavTabs
        tabs={[
          [`/applications/${r.id}`, "Details"],
          [`/applications/${r.id}/fees`, "Fees"],
          [r.status === "approved" ? `/applications/${r.id}/letter` : null, "Letter"], // generated on approval
          [`/applications/${r.id}/activity`, "Activity log"],
        ]}
      />
    </>
  );
}
