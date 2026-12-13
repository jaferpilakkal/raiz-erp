import Link from "next/link";
import { notFound } from "next/navigation";
import { BooksHeader } from "@/components/books/BooksHeader";
import { EntryForm } from "@/components/books/EntryForm";
import { PickerForm } from "@/components/PickerForm";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { requireUser } from "@/lib/auth";
import { FORM_GROUPS, FORM_KINDS, FORMS, type FormKind } from "@/lib/books/forms";
import { today } from "@/lib/db/applications";
import { formChoices } from "@/lib/db/books/add";
import { booksScope } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";

const GROUPS = FORM_GROUPS.map(([group, title]) => ({
  title,
  kinds: FORM_KINDS.filter((k) => FORMS[k].group === group),
})).filter((g) => g.kinds.length);

/** A2, Add: is money leaving, coming in, or not moving now? One form per kind of entry, its two sides shown under it. */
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
  const kind: FormKind = FORM_KINDS.find((k) => k === q.form) ?? "expense";
  const href = (k: FormKind) => `/accounts/add?${new URLSearchParams({ institution: one.id, form: k })}`;

  return (
    <Page template="form">
      <BooksHeader title="Add" {...scope} keep={{ form: kind }} />
      {one.goLive === null ? (
        <EmptyState>Accounts has not started here yet. The super admin starts it in Setup &amp; categories.</EmptyState>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[14rem_1fr]">
          <nav aria-label="Forms" className="hidden gap-4 lg:grid">
            {GROUPS.map((g) => (
              <div key={g.title} className="grid gap-1">
                <h2 className="px-3 text-xs font-semibold text-muted-foreground">{g.title}</h2>
                {g.kinds.map((k) => (
                  <Link
                    key={k}
                    href={href(k)}
                    aria-current={k === kind ? "page" : undefined}
                    className="rounded-lg px-3 py-2 text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground"
                  >
                    {FORMS[k].label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <PickerForm key={kind} className="lg:hidden">
            <input type="hidden" name="institution" value={one.id} />
            <Field label="Form">
              <Select name="form" defaultValue={kind}>
                {GROUPS.map((g) => (
                  <optgroup key={g.title} label={g.title}>
                    {g.kinds.map((k) => (
                      <option key={k} value={k}>
                        {FORMS[k].label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </PickerForm>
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
        </div>
      )}
    </Page>
  );
}
