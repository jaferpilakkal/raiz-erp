import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/ActionForm";
import { BooksHeader } from "@/components/books/BooksHeader";
import { FindStaff } from "@/components/hr/FindStaff";
import { SalaryFields } from "@/components/hr/SalaryFields";
import { BankFields, FileFields, JobFields, PersonFields } from "@/components/hr/StaffFields";
import { BankView, FilesView, PersonView } from "@/components/hr/StaffViews";
import { buttonVariants } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { Section } from "@/components/ui/section";
import { addStaffAction, startEmploymentAction } from "@/lib/actions/hr";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/db/applications";
import { hrScope } from "@/lib/db/hr/scope";
import { employmentsOf, filesIn, hrLists, staffRecord } from "@/lib/db/hr/staff";
import { FILES_OF } from "@/lib/hr/labels";

const GRID = "grid gap-4 sm:grid-cols-2";

/** H4, Add a staff member: first find the person, then one form; only what employing and paying somebody needs is required. */
export default async function AddStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ institution?: string | string[]; person?: string | string[]; new?: string | string[] }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const scope = await hrScope(user, typeof sp.institution === "string" ? sp.institution : undefined, ["hr.manage"]);
  if (!scope) notFound();
  const { all, one } = scope;
  const known = sp.person === undefined ? null : await personToStart(sp.person);
  if (sp.person !== undefined && !known) notFound();
  if (!known && sp.new === undefined)
    return (
      <Page template="form">
        <BooksHeader title="Add a staff member" all={all} one={one} />
        <Section title="Find the person first">
          <FindStaff key={one.id} one={one} today={today()} />
        </Section>
      </Page>
    );
  const lists = await hrLists(one.id);
  const allowances = lists.filter((l) => l.kind === "allowance" && l.isActive);
  return (
    <Page template="form">
      <BooksHeader title="Add a staff member" all={all} one={one} />
      {/* keyed: another institution has other lists, so the form starts again */}
      <ActionForm
        key={one.id}
        action={
          known ? startEmploymentAction.bind(null, one.id, known.member.staffId) : addStaffAction.bind(null, one.id)
        }
        submit={known ? "Start the employment" : "Add staff member"}
        primary
        keeps
        after={
          <Link href={`/hr/staff/new?institution=${one.id}`} className={buttonVariants({ variant: "secondary" })}>
            Cancel
          </Link>
        }
      >
        <div className="grid w-full gap-6">
          <Section title="Person">
            {known ? (
              <div className="grid gap-4">
                <p className="text-sm text-muted-foreground">
                  Known to Raiz already, so this is the same person. Their details, documents and bank are corrected on
                  the profile, once they are employed here.
                </p>
                <PersonView m={known.member} />
                <FilesView files={filesIn(known.files, "person")} part="person" day={today()} />
                <BankView m={known.member} />
              </div>
            ) : (
              <div className={GRID}>
                <PersonFields />
              </div>
            )}
          </Section>
          <Section title="Job">
            <div className={GRID}>
              <JobFields lists={lists} employer={one.name} />
            </div>
          </Section>
          <Section title={known ? "Salary" : "Salary and bank"}>
            <div className="grid gap-4">
              <SalaryFields allowances={allowances} />
              {!known && (
                <div className={GRID}>
                  <BankFields />
                </div>
              )}
            </div>
          </Section>
          <Section title={known ? "Documents of this employment" : "Documents"}>
            <div className="grid gap-4">
              <p className="text-sm text-muted-foreground">
                {known
                  ? "Both optional. They are issued for this employer, so the earlier ones do not count here."
                  : "All optional. A missing Emirates ID or ministry number only shows a quiet note on the staff list."}
              </p>
              <FileFields kinds={known ? FILES_OF.employment : undefined} />
            </div>
          </Section>
          <p className="text-sm text-muted-foreground">
            * required. No role is asked here. An admin gives roles later, on their profile.
          </p>
        </div>
      </ActionForm>
    </Page>
  );
}

/** Somebody whose last employment has ended, or has its last day, with what is their own; null for anybody else. */
async function personToStart(person: string | string[]) {
  if (!z.uuid().safeParse(person).success) return null;
  const [latest] = await employmentsOf(person as string);
  return latest?.lastDay ? staffRecord(latest.id) : null;
}
