import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { NavTabs } from "@/components/NavTabs";
import { ReasonAction } from "@/components/ReasonAction";
import { infoReceivedAction, rejectAction, requestInfoAction } from "@/lib/actions/review";
import { chip, StatusBadge } from "@/components/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Review } from "@/lib/db/review";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";

const pill = "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground";

/**
 * Screens 5 and 6's top bar and tabs: who, where, status, and the workflow buttons (ordinary buttons, not behind the
 * switch). `actions` replaces the Details tab's buttons, as screen 6 draws "← Details" and "Approve" instead; screen 6
 * also draws the pill "admission no · institution · grade" and a "Sibling verified" tag.
 */
export function ReviewHeader({
  review: r,
  showContinue = false,
  actions,
  feesHref,
}: {
  review: Review;
  showContinue?: boolean;
  actions?: ReactNode;
  /** Fee collection's page for this student, for those who may open it (approved forms only). */
  feesHref?: string | null;
}) {
  const open = OPEN_STATUSES.includes(r.status);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5" data-testid="review-top">
        <h1 className="mr-1 text-2xl font-semibold sm:text-[1.625rem]">{r.studentName}</h1>
        <span className={pill} data-testid="review-pill">
          {actions
            ? [r.admissionNo, r.institutionName, formatGrade(r.gradeName)].filter(Boolean).join(" · ")
            : r.institutionName}
        </span>
        <span className={pill}>{formatAdmissionType(r.admissionType)}</span>
        {actions && r.siblingVerdict === "verified" && <span className={chip("ok")}>Sibling verified</span>}
        <StatusBadge status={r.listStatus} testId="review-status" />
        <div className="ml-auto flex flex-wrap justify-end gap-2">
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
              {feesHref && (
                <Link prefetch={false} href={feesHref} className={buttonVariants()}>
                  Open fees
                  <LinkPending />
                </Link>
              )}
              {open && showContinue && <Button form="officer-confirm">Continue to fees →</Button>}
              {/* once confirmed; before that, Continue on the Details tab is the way on */}
              {open && !showContinue && r.admissionNo && (
                <Link prefetch={false} href={`/applications/${r.id}/fees`} className={buttonVariants()}>
                  Continue to fees →
                  <LinkPending />
                </Link>
              )}
            </>
          )}
        </div>
      </div>
      {r.status === "needs_info" && r.needsInfoNote && (
        <p className="rounded-lg bg-status-parent-soft px-4 py-3 text-sm text-status-parent">
          Info requested: {r.needsInfoNote}
        </p>
      )}
      {r.status === "rejected" && r.rejectionReason && (
        <p className="rounded-lg bg-status-closed-soft px-4 py-3 text-sm text-status-closed">
          Rejected: {r.rejectionReason}
        </p>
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
