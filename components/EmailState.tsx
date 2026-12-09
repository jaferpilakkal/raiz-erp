import { Recheck } from "@/components/Recheck";
import type { SendState } from "@/lib/db/email";
import { formatDateTime } from "@/lib/format";

/**
 * What became of a document's mail to the parents (ADR-029): one quiet line under its buttons. `waiting` is the
 * moment after a save, when the mail is on its way and has no row yet: the page looks again until it has one.
 */
export function EmailState({
  on,
  to,
  state,
  waiting = false,
}: {
  on: boolean;
  to: string[];
  state?: SendState;
  waiting?: boolean;
}) {
  const failed = state?.failed.length ? `Failed: ${state.failed.join(", ")}` : null;
  return (
    <p className="text-sm text-muted-foreground" data-testid="email-state">
      {!on ? (
        "Email is not set up"
      ) : !to.length ? (
        "No email on file"
      ) : !state ? (
        waiting ? (
          <>
            {`Emailing to ${to.join(", ")}`}
            <Recheck />
          </>
        ) : (
          "Not emailed"
        )
      ) : (
        <>
          {state.sent.length > 0 && `Emailed to ${state.sent.join(", ")} at ${formatDateTime(state.at)}`}
          {failed && <span className="block text-destructive">{failed}</span>}
        </>
      )}
    </p>
  );
}
