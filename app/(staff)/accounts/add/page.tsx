import Link from "next/link";
import { notFound } from "next/navigation";
import { AdjustmentForm } from "@/components/books/AdjustmentForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { EntryForm } from "@/components/books/EntryForm";
import { PickerForm } from "@/components/PickerForm";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { FORM_GROUPS, FORM_KINDS, FORMS, type FormKind } from "@/lib/books/forms";
import { today } from "@/lib/db/applications";
import { adjustmentPlaces, formChoices } from "@/lib/db/books/add";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";

const ADJUSTMENT = "adjustment";

/** A2, Add: what the accountant means to do, in groups. One form per kind of entry, its two sides shown under it. */
export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string; form?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const scope = await booksScope(user, q.institution);
  if (!scope) notFound();
  const { one } = scope;
  const mayAdjust = authorize(user, "accounts.manage", { institutionId: one.id }).ok;
  const groups = [
    ...FORM_GROUPS.map(([group, title, about]) => ({
      title,
      about,
      forms: FORM_KINDS.filter((k) => FORMS[k].group === group).map((k): [string, string] => [k, FORMS[k].label]),
    })),
    ...(mayAdjust
      ? [
          {
            title: "Accounting adjustments",
            about: "Make manual changes to the books",
            forms: [[ADJUSTMENT, "Make an adjustment entry"]] as [string, string][],
          },
        ]
      : []),
  ];
  const adjusting = mayAdjust && q.form === ADJUSTMENT;
  const kind: FormKind = FORM_KINDS.find((k) => k === q.form) ?? "expense";
  const chosen = adjusting ? ADJUSTMENT : kind;
  const href = (k: string) => `/accounts/add?${new URLSearchParams({ institution: one.id, form: k })}`;

  return (
    <Page template="form">
      <BooksHeader title="Add" {...scope} keep={{ form: chosen }} />
      {one.goLive === null ? (
        <EmptyState>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</EmptyState>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[14rem_1fr]">
          <nav aria-label="Forms" className="hidden gap-4 lg:grid">
            {groups.map((g) => (
              <div key={g.title} className="grid gap-1">
                <h2 className="px-3 text-sm font-semibold">{g.title}</h2>
                <p className="px-3 text-xs text-muted-foreground">{g.about}</p>
                {g.forms.map(([k, label]) => (
                  <Link
                    key={k}
                    href={href(k)}
                    aria-current={k === chosen ? "page" : undefined}
                    className="rounded-lg px-3 py-2 text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <PickerForm key={chosen} className="lg:hidden">
            <input type="hidden" name="institution" value={one.id} />
            <Field label="Form">
              <Select name="form" defaultValue={chosen}>
                {groups.map((g) => (
                  <optgroup key={g.title} label={g.title}>
                    {g.forms.map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </PickerForm>
          {adjusting ? (
            <Section
              title="Make an adjustment entry"
              hint={<span className="text-sm text-muted-foreground">Super admin only</span>}
            >
              <AdjustmentForm
                key={one.id}
                institutionId={one.id}
                today={today()}
                {...await adjustmentPlaces(db(), one.id)}
              />
            </Section>
          ) : (
            <Section
              title={FORMS[kind].label}
              hint={<span className="text-sm text-muted-foreground">{FORMS[kind].hint}</span>}
            >
              <EntryForm
                key={`${one.id} ${kind}`}
                kind={kind}
                institutionId={one.id}
                today={today()}
                choices={await formChoices(db(), one.id)}
              />
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}
