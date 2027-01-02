import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Clock, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdjustmentForm } from "@/components/books/AdjustmentForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { EntryForm } from "@/components/books/EntryForm";
import { EmptyState } from "@/components/ui/empty-state";
import { InstitutionName } from "@/components/ui/institution-name";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import type { Role } from "@/components/ui/status-roles";
import { MARK_LOOK } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { FORM_GROUPS, FORM_KINDS, FORMS, markOf, type FormMark } from "@/lib/books/forms";
import { today } from "@/lib/db/applications";
import { adjustmentPlaces, formChoices } from "@/lib/db/books/add";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";

const ADJUSTMENT = "adjustment";

const MARKS: Record<FormMark, { icon: LucideIcon; text: string; role: Role }> = {
  in: { icon: ArrowDownLeft, text: "Money in", role: "success" },
  out: { icon: ArrowUpRight, text: "Money out", role: "danger" },
  between: { icon: ArrowLeftRight, text: "Transfer", role: "info" },
  later: { icon: Clock, text: "Not paid", role: "neutral" },
};

const Mark = ({ icon: Icon, role }: { icon: LucideIcon; role?: Role }) => (
  <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${role ? MARK_LOOK[role] : "bg-muted"}`}>
    <Icon aria-hidden="true" className="size-4" />
  </span>
);

const Choice = ({ href, label, children }: { href: string; label: string; children: React.ReactNode }) => (
  <Link
    href={href}
    className="flex min-h-14 items-center gap-3 rounded-lg border px-3 py-2 hover:border-primary hover:bg-muted"
  >
    {children}
    <span className="text-sm font-semibold">{label}</span>
  </Link>
);

const GRID = "grid gap-3 md:grid-cols-2 lg:grid-cols-3";

/** A2, Add: what the accountant means to do, in groups. Each opens its form, with its journal entry beside it. */
export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string; form?: string; money?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, q.institution);
  if (!scope) notFound();
  const { one } = scope;
  const mayAdjust = authorize(user, "accounts.manage", { institutionId: one.id }).ok;
  const adjusting = mayAdjust && q.form === ADJUSTMENT;
  const kind = FORM_KINDS.find((k) => k === q.form);
  const href = (k: string) => `/accounts/add?${new URLSearchParams({ institution: one.id, form: k })}`;

  if (one.goLive !== null && (kind || adjusting)) {
    const title = kind ? FORMS[kind].label : "Adjustment entry";
    const choices = kind && (await formChoices(db(), one.id));
    const money = choices && choices.money.find((o) => o.value === q.money)?.value;
    return (
      <Page template="form">
        <div className="mb-5">
          <PageHeader
            title={title}
            breadcrumb={[{ label: "Add", href: `/accounts/add?institution=${one.id}` }, { label: title }]}
            // which institution it is saved in, for whoever has more than one
            meta={
              scope.all.length > 1 && (
                <p className="text-sm text-muted-foreground">
                  <InstitutionName name={one.name} />
                </p>
              )
            }
          />
        </div>
        {choices ? (
          <EntryForm
            key={`${one.id} ${kind} ${money}`}
            draft={`${user.id} ${one.id} ${kind} ${money}`}
            kind={kind}
            institutionId={one.id}
            today={today()}
            choices={choices}
            money={money}
          />
        ) : (
          <AdjustmentForm
            key={one.id}
            draft={`${user.id} ${one.id}`}
            institutionId={one.id}
            today={today()}
            {...await adjustmentPlaces(db(), one.id)}
          />
        )}
      </Page>
    );
  }

  return (
    <Page template="dashboard">
      <BooksHeader title="Add" {...scope} />
      {one.goLive === null ? (
        <EmptyState>Accounts not started</EmptyState>
      ) : (
        <div className="grid gap-8 max-md:gap-6">
          <ul aria-label="Marks" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {Object.values(MARKS).map((m) => (
              <li key={m.text} className="flex items-center gap-2">
                <Mark {...m} />
                {m.text}
              </li>
            ))}
          </ul>
          {FORM_GROUPS.map(([group, title]) => (
            <Section key={group} title={title}>
              <div className={GRID}>
                {FORM_KINDS.filter((k) => FORMS[k].group === group).map((k) => (
                  <Choice key={k} href={href(k)} label={FORMS[k].label}>
                    <Mark {...MARKS[markOf(k)]} />
                  </Choice>
                ))}
              </div>
            </Section>
          ))}
          {mayAdjust && (
            <Section title="Accounting adjustments">
              <div className={GRID}>
                <Choice href={href(ADJUSTMENT)} label="Adjustment entry">
                  <Mark icon={SlidersHorizontal} />
                </Choice>
              </div>
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}
