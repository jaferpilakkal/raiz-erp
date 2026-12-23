import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Dialog } from "@/components/Dialog";
import { Phone } from "@/components/RecordSections";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { answerChangeAction, declineChangeAction } from "@/lib/actions/families";
import { answerValues, type WaitingChange } from "@/lib/db/families";
import { andList, firstName } from "@/lib/families/labels";
import { HEALTH_MAX } from "@/lib/validators/students";

const whose = (r: WaitingChange) => `${r.contact ?? "The family"}’s request`; // a pupil from before the system

const HEALTH = [
  ["healthConditions", "Conditions"],
  ["healthAllergies", "Allergies"],
  ["healthMedication", "Medication"],
  ["healthNotes", "Notes"],
] as const;

/** The answer window (P11): what was asked, today's values to type over, and whose cards change. */
export async function AnswerWindow({
  request: r,
  closeHref,
  declineHref,
  both,
}: Props & {
  declineHref: string;
  /** This login holds both institutions, and so saves for both (plan stage-4, gap 25). */
  both: boolean;
}) {
  const now = await answerValues(r);
  const names = r.children.map(firstName);
  return (
    <Dialog title={whose(r)} closeHref={closeHref}>
      <ActionForm
        key={r.id}
        action={answerChangeAction.bind(null, r.id)}
        submit="Save and answer"
        primary
        keeps
        className="flex flex-wrap items-center justify-end gap-2 text-sm"
        after={
          <Link
            href={declineHref}
            prefetch={false}
            scroll={false}
            className={buttonVariants({ variant: "secondary", className: "-order-1" })}
          >
            Decline…
          </Link>
        }
      >
        <div className="-order-2 flex w-full flex-col gap-3">
          <p className="break-words whitespace-pre-line">{r.ask}</p>
          <input type="hidden" name="about" value={now.about} />
          {now.about === "health" ? (
            <>
              <input type="hidden" name="studentVersion" value={now.child.version} />
              {HEALTH.map(([name, label]) => (
                <Field key={name} label={label}>
                  <Textarea name={name} defaultValue={now.child[name] ?? ""} rows={2} maxLength={HEALTH_MAX[name]} />
                </Field>
              ))}
            </>
          ) : (
            <>
              <input type="hidden" name="familyVersion" value={now.family.version} />
              {(["father", "mother"] as const).map((who) => {
                const p = now[who];
                const title = who === "father" ? "Father" : "Mother";
                return (
                  p && (
                    <div key={who} className="flex flex-col gap-3">
                      <Phone label={`${title}’s mobile`} name={`${who}Mobile`} value={p.mobile} />
                      <Phone label={`${title}’s WhatsApp`} name={`${who}Whatsapp`} value={p.whatsapp} />
                      <Field label={`${title}’s email`}>
                        <Input name={`${who}Email`} type="email" defaultValue={p.email ?? ""} />
                      </Field>
                    </div>
                  )
                );
              })}
              <Field label="Home" required>
                <Input name="villaDetails" defaultValue={now.family.villaDetails ?? ""} required />
              </Field>
            </>
          )}
          <p className="text-xs text-muted-foreground">
            {now.about === "health"
              ? `Changed for ${andList(names)} alone.`
              : `Changed for ${andList(names)}${names.length > 1 ? " together" : ""}. ${both ? "The children" : "Children of the institution that saves it"} get new cards, because their QR code holds the number.${both ? "" : " The other institution’s follow when its office next saves the child."}`}
          </p>
        </div>
      </ActionForm>
    </Dialog>
  );
}

type Props = { request: WaitingChange; closeHref: string };

export function DeclineWindow({ request: r, closeHref }: Props) {
  return (
    <Dialog title={`Decline ${whose(r)}?`} closeHref={closeHref}>
      <ActionForm
        key={r.id}
        action={declineChangeAction.bind(null, r.id)}
        submit="Decline"
        danger
        keeps
        className="flex flex-col items-start gap-3 text-sm"
      >
        <Field label="Reason" required hint="The parent sees it." className="w-full">
          <Textarea name="reason" rows={2} required maxLength={1000} />
        </Field>
      </ActionForm>
    </Dialog>
  );
}
