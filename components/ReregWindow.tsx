// Y1's window: opens re-registration for an institution's next year, or changes its days.
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { Alert } from "@/components/ui/alert";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveWindowAction } from "@/lib/actions/reregistration";
import type { openingOf } from "@/lib/db/reregistration";
import { formatYear } from "@/lib/format";

type Opening = NonNullable<Awaited<ReturnType<typeof openingOf>>>;
type Count = Opening["asked"];

const span = (grades: string[]) => (grades.length > 1 ? `from ${grades[0]} to ${grades.at(-1)}` : `in ${grades[0]}`);

/** Who is asked and who finishes, in Y1's words. */
function counts(asked: Count, finish: Count) {
  const ask = asked.count
    ? `${asked.count} ${asked.count === 1 ? "answer is" : "answers are"} asked for: every child ${span(asked.grades)}.`
    : "No answers are asked for.";
  if (!finish.count) return ask;
  const of = new Intl.ListFormat("en-GB").format(finish.grades);
  return finish.count === 1
    ? `${ask} The 1 child of ${of} finishes and is not asked.`
    : `${ask} The ${finish.count} children of ${of} finish and are not asked.`;
}

export function ReregWindow({
  institution,
  opening: { next, asked, finish, elsewhere },
  closeHref,
}: {
  institution: { id: string; name: string };
  opening: Opening;
  closeHref: string;
}) {
  const year = formatYear(next.label);
  const changing = !!next.reregCloses;
  return (
    <Dialog
      title={changing ? `Re-registration for ${year}` : `Open re-registration for ${year}`}
      closeHref={closeHref}
      closeButton={false}
    >
      <DialogForm
        action={saveWindowAction.bind(null, institution.id)}
        submit={changing ? "Save the dates" : "Open re-registration"}
        closeHref={closeHref}
      >
        <Field label="Institution">
          <Input value={institution.name} disabled readOnly />
        </Field>
        <Field label="First day" required>
          {/* fixed once it has opened, and still sent */}
          <DateField name="opens" defaultValue={next.reregOpens ?? ""} readOnly={!!next.reregOpenedAt} required />
        </Field>
        <Field label="Last day" required>
          <DateField name="closes" defaultValue={next.reregCloses ?? ""} required />
        </Field>
        <Alert tone="info">{counts(asked, finish)}</Alert>
        {!next.reregOpenedAt && (
          <>
            <Alert tone="warning">
              {[
                "It cannot be opened while a grade has no fees for next year.",
                ...elsewhere.map((g) => `For ${g.grade} that is ${g.next}.`),
              ].join(" ")}
            </Alert>
            <p className="text-sm text-muted-foreground">
              On the first day every parent gets one email and a bell. Raiz sends about 40 emails an hour, so a thousand
              take about a day. The admission form opens for {year} too.
            </p>
          </>
        )}
      </DialogForm>
    </Dialog>
  );
}
