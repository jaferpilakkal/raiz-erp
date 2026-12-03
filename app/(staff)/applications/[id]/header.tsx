import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { LinkPending } from "@/components/LinkPending";
import { MetaList } from "@/components/ui/meta-list";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { ReasonAction } from "@/components/ReasonAction";
import { infoReceivedAction, rejectAction, requestInfoAction } from "@/lib/actions/review";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { STATUS_ROLE } from "@/components/ui/status-roles";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Review } from "@/lib/db/review";
import { formatAdmissionType, formatGrade } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";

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
      <div data-testid="review-top">
        <PageHeader
          title={r.studentName}
          breadcrumb={[{ label: "Submissions", href: "/submissions" }, { label: r.studentName }]}
          status={
            <>
              <Badge role={STATUS_ROLE[r.listStatus]} testId="review-status">
                {STATUS_LABEL[r.listStatus]}
              </Badge>
              {actions && r.siblingVerdict === "verified" && <Badge role="success">Sibling verified</Badge>}
            </>
          }
          meta={
            <div data-testid="review-pill">
              <MetaList>
                {r.admissionNo}
                {r.institutionName}
                {formatGrade(r.gradeName)}
                {formatAdmissionType(r.admissionType)}
              </MetaList>
            </div>
          }
          actions={
            actions ?? (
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
                    Fee account
                    <LinkPending />
                  </Link>
                )}
                {open && showContinue && <Button form="officer-confirm">Confirm and continue</Button>}
                {/* once confirmed; before that, Continue on the Details tab is the way on */}
                {open && !showContinue && r.admissionNo && (
                  <Link prefetch={false} href={`/applications/${r.id}/fees`} className={buttonVariants()}>
                    Continue to fees
                    <ArrowRight aria-hidden="true" className="size-4" />
                    <LinkPending />
                  </Link>
                )}
              </>
            )
          }
        />
      </div>
      {r.status === "needs_info" && r.needsInfoNote && <Alert tone="warning">Info requested: {r.needsInfoNote}</Alert>}
      {r.status === "rejected" && r.rejectionReason && <Alert tone="danger">Rejected: {r.rejectionReason}</Alert>}
      <Tabs
        className="mb-5"
        items={[
          { href: `/applications/${r.id}`, label: "Details" },
          { href: `/applications/${r.id}/fees`, label: "Fees" },
          { href: r.status === "approved" ? `/applications/${r.id}/letter` : null, label: "Letter" }, // generated on approval
          { href: `/applications/${r.id}/activity`, label: "Activity log" },
        ]}
      />
    </>
  );
}
