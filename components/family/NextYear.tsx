import Link from "next/link";
import { ChildPhoto, PARENT_LINK } from "@/components/family/parts";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { InstitutionName } from "@/components/ui/institution-name";
import type { familyHome } from "@/lib/db/family/home";
import { andList } from "@/lib/families/labels";
import { formatDate, formatPhone } from "@/lib/format";

type Question = Awaited<ReturnType<typeof familyHome>>["questions"][number];

function Answer({ q }: { q: Question }) {
  const name = q.year.shortName;
  const page = `/family/re-register/${q.enrolmentId}`;
  const leaving = `/family?dialog=leaving&child=${q.enrolmentId}`;
  const notComing = (className: string) => (
    <Link href={leaving} scroll={false} aria-label={`${name} is not coming back`} className={className}>
      Not coming back
    </Link>
  );
  const reRegister = (className: string) => (
    <Link href={page} aria-label={`Re-register ${name}`} className={className}>
      Re-register
    </Link>
  );
  switch (q.state) {
    case "ask":
      return (
        <div className="flex flex-wrap gap-3">
          {reRegister(buttonVariants({ variant: "primary", size: "lg" }))}
          {notComing(buttonVariants({ variant: "secondary", size: "lg" }))}
        </div>
      );
    case "sent":
      return (
        <>
          <Badge role="warning">Sent, waiting for the school</Badge>
          {q.open && (
            <div className="flex flex-wrap gap-6">
              <Link href={page} aria-label={`Change the answer for ${name}`} className={PARENT_LINK}>
                Change
              </Link>
              {notComing(PARENT_LINK)}
            </div>
          )}
        </>
      );
    case "placed":
      return (
        <>
          <Badge role="success">Re-registered: {q.next}</Badge>
          {q.letterId && (
            <a
              href={`/api/family/documents/${q.letterId}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open the letter of ${name}`}
              className={PARENT_LINK}
            >
              Open the letter
            </a>
          )}
        </>
      );
    case "not_coming":
      return (
        <>
          <Badge role="neutral">Not coming back</Badge>
          {q.open ? (
            reRegister(PARENT_LINK)
          ) : (
            <p className="text-sm">If you change your mind before {formatDate(q.endDate)}, call the office.</p>
          )}
        </>
      );
    case "call":
      return (
        <>
          <Badge role="warning">Please call the school</Badge>
          {q.phone && (
            <a href={`tel:${q.phone}`} className={PARENT_LINK}>
              {formatPhone(q.phone)}
            </a>
          )}
        </>
      );
  }
}

/** Y3: the question of next year, a line for each child asked. */
export function NextYear({ questions }: { questions: Question[] }) {
  if (!questions.length) return null;
  const waiting = questions.filter((q) => q.state === "ask");
  return (
    <section aria-labelledby="next-year" className="grid gap-2">
      <h2 id="next-year" className="text-base font-semibold text-brand-deep">
        {waiting.length ? (
          <Badge role="warning">
            Next school year: please answer by {formatDate(waiting.map((q) => q.closes).sort()[0]!)}
          </Badge>
        ) : (
          "Next school year"
        )}
      </h2>
      {waiting.length > 0 && (
        <p className="text-sm text-muted-foreground">For {andList(waiting.map((q) => q.year.shortName))}</p>
      )}
      <ul data-surface="" className="grid divide-y divide-border border-y border-border max-md:border-y-0">
        {questions.map((q) => (
          <li key={q.enrolmentId} data-testid="next-year" className="grid gap-2 py-3">
            <div className="flex items-center gap-4">
              <ChildPhoto enrolmentId={q.enrolmentId} name={q.name} hasPhoto={q.year.hasPhoto} />
              <div className="grid min-w-0 justify-items-start">
                <strong className="font-semibold">{q.name}</strong>
                <p className="text-sm text-muted-foreground">
                  Now {q.now}
                  {q.next && `, next year ${q.next}`}
                </p>
                <p className="text-sm text-muted-foreground">
                  <InstitutionName name={q.institution} tone={q.year.tone} />
                </p>
              </div>
            </div>
            <div className="grid justify-items-start gap-2">
              <Answer q={q} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
