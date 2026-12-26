import type { Metadata } from "next";
import Link from "next/link";
import { PARENT_LINK } from "@/components/family/parts";
import { PickerForm } from "@/components/PickerForm";
import { SENDER } from "@/components/teachers/circulars";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { requireFamily } from "@/lib/auth/family";
import { familyTabs } from "@/lib/db/family/children";
import { familyCirculars } from "@/lib/db/family/reads";
import { firstName } from "@/lib/families/labels";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Circulars | Raiz" };

/** P8: the circulars for the children, by who they are from and which child they are for. */
export default async function CircularsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const [sp, family] = await Promise.all([searchParams, requireFamily()]);
  const [all, found] = await Promise.all([familyCirculars(family), familyTabs(family, undefined)]);
  // the children by their own ids: one at both institutions is one child here
  const { children } = found!;
  const shown = all.filter((c) => (!sp.from || c.sender === sp.from) && (!sp.child || c.studentIds.includes(sp.child)));

  return (
    <>
      <h1 className="text-2xl font-semibold text-brand-deep">Circulars</h1>
      <PickerForm data-scope="" className="grid grid-cols-2 gap-4 sm:flex">
        <Field label="From">
          <Select name="from" defaultValue={sp.from ?? ""}>
            <option value="">All</option>
            {Object.entries(SENDER).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Child">
          <Select name="child" defaultValue={sp.child ?? ""}>
            <option value="">All</option>
            {children.map((c) => (
              <option key={c.studentId} value={c.studentId}>
                {firstName(c.name)}
              </option>
            ))}
          </Select>
        </Field>
      </PickerForm>
      {shown.length ? (
        <ul className="grid divide-y divide-border" data-testid="family-circulars">
          {shown.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 py-3">
              <span className="grid min-w-0 justify-items-start gap-1">
                <strong className="font-semibold">{c.title}</strong>
                <span className="text-sm text-muted-foreground">
                  {SENDER[c.sender]}, {formatDate(c.postedOn)}. For {c.for}
                </span>
                {c.fresh && <Badge role="warning">New</Badge>}
              </span>
              <Link href={`/family/circulars/${c.id}`} aria-label={`Open ${c.title}`} className={PARENT_LINK}>
                Open
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>No circular{all.length ? " for this choice" : " yet"}.</EmptyState>
      )}
    </>
  );
}
