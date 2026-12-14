import type { ReactNode } from "react";
import { PickerForm } from "@/components/PickerForm";
import { Field } from "@/components/ui/field";
import { InstitutionName } from "@/components/ui/institution-name";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeBar } from "@/components/ui/scope-bar";
import { Select } from "@/components/ui/select";
import { ALL, type BooksOf } from "@/lib/db/books/scope";

/** An Accounts screen's title and whose books it shows: a picker for whoever keeps more than one. */
export function BooksHeader({
  title,
  all,
  one,
  actions,
  pick,
  keep = {},
  together,
}: {
  title: string;
  all: BooksOf[];
  one: BooksOf;
  actions?: ReactNode;
  /** More pickers beside the institution: they reload the page too. */
  pick?: ReactNode;
  /** What stays chosen in the address when the institution changes. */
  keep?: Record<string, string>;
  /** Offers all institutions together, and whether they are chosen. */
  together?: boolean;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3">
      <PageHeader
        title={title}
        actions={actions}
        meta={
          all.length === 1 && (
            <p className="text-sm text-muted-foreground">
              <InstitutionName name={one.name} />
            </p>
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
                  {together !== undefined && <option value={ALL}>All institutions together</option>}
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
