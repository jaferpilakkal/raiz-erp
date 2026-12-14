import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";
import { may } from "@/lib/authz";
import { hrStarted } from "@/lib/db/hr/start";

export default async function SetupLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const shared = may(user, "masters.manage");
  const tabs = [
    { href: "/masters", label: "Institutions" },
    shared && { href: "/masters/programs", label: "Programs" },
    shared && { href: "/masters/grades", label: "Grades" },
    shared && { href: "/masters/years", label: "Academic years" },
    may(user, "staff.manage") && { href: "/masters/staff", label: "Staff access" },
    may(user, "institution.settings") &&
      !(await hrStarted()) && { href: "/masters/staff-members", label: "Staff members" },
  ].filter((t): t is { href: string; label: string } => Boolean(t));
  return (
    <Page template="settings">
      <div className="mb-3">
        <PageHeader title="Masters" />
      </div>
      <Tabs className="mb-5" items={tabs} />
      <div className="flex flex-col gap-5">{children}</div>
    </Page>
  );
}
