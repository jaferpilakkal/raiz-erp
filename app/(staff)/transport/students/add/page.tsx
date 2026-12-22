import { Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { AddForm } from "@/components/transport/change-forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { childStamp } from "@/lib/db/transport/child";
import { addable, areaChoices, busLinesOf, found } from "@/lib/db/transport/changes";
import { monthColumns } from "@/lib/fees/terms";
import { formatClass } from "@/lib/format";
import { addMonths } from "@/lib/workflows/transport/changes";

const SHOWN = 20;

/** R4, Add student: find the child first, then the area, the point, the route and the months. */
export default async function AddTransportStudentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const param = (name: string) => (typeof sp[name] === "string" ? sp[name] : "");
  const scope = await hrScope(user, param("institution") || undefined, ["transport.manage"]);
  if (!scope) notFound();
  const { one } = scope;
  const list = `/transport/students?institution=${one.id}`;
  const here = `/transport/students/add?institution=${one.id}`;
  const children = await addable(one.id);
  const child = children.find((c) => c.id === param("student"));
  const q = param("q").slice(0, 120);
  const matches = found(children, q);
  const describe = (c: (typeof children)[number]) =>
    [c.name, c.admissionNo, formatClass(c.gradeName, c.divisionName)].filter(Boolean).join(", ");

  return (
    <Page template="form" className="grid gap-5">
      <PageHeader
        title="Add student"
        breadcrumb={[{ label: "Students", href: list }, { label: "Add student" }]}
        meta={
          <MetaList>
            <InstitutionName name={one.name} />
          </MetaList>
        }
      />
      {child ? (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p>
              <span className="block font-semibold">Student</span>
              {describe(child)}
            </p>
            <Link href={here} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Choose another
              <LinkPending />
            </Link>
          </div>
          <Chosen key={child.id} child={child} institutionId={one.id} />
        </div>
      ) : (
        <div className="grid gap-4">
          <form className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="institution" value={one.id} />
            <Field label="Student" className="w-full max-w-md">
              <Input
                key={q}
                name="q"
                type="search"
                defaultValue={q}
                maxLength={120}
                autoComplete="off"
                placeholder="Name or admission number"
                required
              />
            </Field>
            <Button variant="secondary">
              <Search aria-hidden="true" />
              Find
            </Button>
          </form>
          <div aria-live="polite" data-testid="found">
            {matches.length > 0 ? (
              <ul className="grid max-w-xl divide-y divide-border border-y border-border text-sm">
                {matches.slice(0, SHOWN).map((c) => (
                  <li key={c.id}>
                    <Link prefetch={false} href={`${here}&student=${c.id}`} className="block py-3 hover:bg-muted">
                      {describe(c)}
                      <LinkPending />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              q && <EmptyState>No student without transport matches.</EmptyState>
            )}
            {matches.length > SHOWN && (
              <p className="mt-2 text-sm text-muted-foreground">There are more. Type more of the name.</p>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

async function Chosen({
  child,
  institutionId,
}: {
  child: Awaited<ReturnType<typeof addable>>[number];
  institutionId: string;
}) {
  const now = today();
  const open = addMonths(child, now) ?? [];
  if (!open.length) return <EmptyState>No month of this year can be billed any more.</EmptyState>;
  const [areas, lines] = await Promise.all([areaChoices(child, child.endDate, now), busLinesOf(child.feePlanId)]);
  return (
    <AddForm
      enrolmentId={child.id}
      seen={childStamp(child)}
      doneHref={`/transport/students/${child.id}?institution=${institutionId}`}
      fees={{ year: child.year, lines }}
      areas={areas.filter((a) => a.monthly !== null)}
      areaId={child.areaId}
      pickupPoint={child.pickupPoint}
      // past months cannot be chosen here: they show as off, also one an earlier ride was billed
      months={monthColumns(child.year).map((m) => ({
        bit: m.bit,
        name: m.name,
        fixed: !open.includes(m.bit),
      }))}
    />
  );
}
