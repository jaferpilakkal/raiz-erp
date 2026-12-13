import type { ActionResult } from "@/lib/actions/auth";
import { Textarea } from "@/components/ui/input";
import { ActionForm } from "./ActionForm";
import { Disclosure } from "./Disclosure";

const panel = "mt-2 rounded-lg border bg-card p-4 shadow-[var(--shadow-menu)] sm:absolute sm:right-0 sm:z-10 sm:w-80"; // design-scale: allow a popover floats, through the menu token

/** A workflow button that needs a note first (Request info, Reject): opens a small form under the button. */
export function ReasonAction({
  label,
  prompt,
  name,
  action,
}: {
  label: string;
  prompt: string;
  name: "note" | "reason";
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
}) {
  return (
    <Disclosure
      label={label}
      variant={name === "reason" ? "danger" : "secondary"}
      testId={`reason-${name}`}
      className="relative"
      panelClassName={panel}
    >
      <ActionForm action={action} submit={label} danger={name === "reason"}>
        <label className="flex w-full flex-col gap-2">
          <span className="font-semibold">{prompt}</span>
          <Textarea name={name} required maxLength={1000} rows={3} />
        </label>
      </ActionForm>
    </Disclosure>
  );
}
