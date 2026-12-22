import type { ReactNode } from "react";
import { PickerForm } from "@/components/PickerForm";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Select } from "@/components/ui/select";
import { ALL } from "@/lib/db/books/scope";

type Of = { id: string; name: string };

/** An Accounts or HR screen's title and the institution it is about: a picker for whoever has more than one. */
export function BooksHeader({
  title,
  count,
  all,
  one,
  actions,
  pick,
  keep = {},
  together,
  note,
  breadcrumb,
}: {
  title: string;
  count?: number;
  all: Of[];
  one: Of;
  actions?: ReactNode;
  /** More pickers beside the institution: they reload the page too. */
  pick?: ReactNode;
  /** What stays chosen in the address when the institution changes. */
  keep?: Record<string, string>;
  /** Offers all institutions together, and whether they are chosen. */
  together?: boolean;
  /** A fact about what is listed, before the institution ("From October 2027"). */
  note?: string;
  /** The portal, over a dashboard's title. */
  breadcrumb?: string;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3">
      <PageHeader
        title={title}
        count={count}
        breadcrumb={breadcrumb ? [{ label: breadcrumb }] : undefined}
        actions={actions}
        meta={
          note ? (
            <MetaList>
              {note}
              {all.length === 1 && <InstitutionName name={one.name} />}
            </MetaList>
          ) : (
            all.length === 1 && (
              <p className="text-sm text-muted-foreground">
                <InstitutionName name={one.name} />
              </p>
            )
          )
        }
      />
      {(all.length > 1 || pick) && (
        <PickerForm key={together ? ALL : one.id}>
          {Object.entries(keep).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <ScopeBar label="Scope">
            {all.length > 1 && (
              <Field label="Institution">
                <Select name="institution" defaultValue={together ? ALL : one.id} className="w-auto">
                  {all.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                  {together !== undefined && <option value={ALL}>All institutions</option>}
                </Select>
              </Field>
            )}
            {pick}
          </ScopeBar>
        </PickerForm>
      )}
    </div>
  );
}
