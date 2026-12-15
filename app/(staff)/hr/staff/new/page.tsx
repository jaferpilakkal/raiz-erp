import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { SalaryFields } from "@/components/hr/SalaryFields";
import { BankFields, FileFields, JobFields, PersonFields } from "@/components/hr/StaffFields";
import { buttonVariants } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { addStaffAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { hrScope } from "@/lib/db/hr/scope";
import { hrLists } from "@/lib/db/hr/staff";

const GRID = "grid gap-4 sm:grid-cols-2";

/** H4, Add a staff member: one form; only what employing and paying somebody needs is required. It asks no role. */
export default async function AddStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[] }>;
}) {
  const user = await requireUser();
  const { institution } = await searchParams;
  const scope = await hrScope(user, typeof institution === "string" ? institution : undefined, ["hr.manage"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const lists = await hrLists(one.id);
  return (
    <Page template="form">
      <BooksHeader title="Add a staff member" all={all} one={one} />
      {/* keyed: another institution has other lists, so the form starts again */}
      <ActionForm
        key={one.id}
        action={addStaffAction.bind(null, one.id)}
        submit="Add staff member"
        primary
        keeps
        after={
          <Link href={`/hr/staff?institution=${one.id}`} className={buttonVariants({ variant: "secondary" })}>
            Cancel
          </Link>
        }
      >
        <div className="grid w-full gap-6">
          <Section title="Person">
            <div className={GRID}>
              <PersonFields />
            </div>
          </Section>
          <Section title="Job">
            <div className={GRID}>
              <JobFields lists={lists} employer={one.name} />
            </div>
          </Section>
          <Section title="Salary and bank">
            <div className="grid gap-4">
              <SalaryFields allowances={lists.filter((l) => l.kind === "allowance" && l.isActive)} />
              <div className={GRID}>
                <BankFields />
              </div>
            </div>
          </Section>
          <Section title="Documents">
            <div className="grid gap-4">
              <p className="text-sm text-muted-foreground">
                All optional. A missing Emirates ID or ministry number only shows a quiet note on the staff list.
              </p>
              <FileFields />
            </div>
          </Section>
          <p className="text-sm text-muted-foreground">
            * required. No role is asked here. Without one the person has no login; an admin gives roles later, on their
            profile.
          </p>
        </div>
      </ActionForm>
    </Page>
  );
}
