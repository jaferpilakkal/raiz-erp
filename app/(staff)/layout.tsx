import { LogOut } from "lucide-react";
import { Suspense } from "react";
import { Bell } from "@/components/Bell";
import { InstitutionTones } from "@/components/ui/institution-name";
import { Toaster } from "@/components/ui/toast";
import { StaffNav, type NavLink } from "@/components/StaffNav";
import { logoutAction } from "@/lib/actions/auth";
import { requireUser, type SessionUser } from "@/lib/auth";
import { may, roleText } from "@/lib/authz";
import { DASHBOARD_SCOPE } from "@/lib/db/applications";
import { bell } from "@/lib/db/bell";
import { institutionTones } from "@/lib/db/institutions";
import { pendingRefundRequests } from "@/lib/db/refund-requests";
import { formatDateTime } from "@/lib/format";

/** Streamed in after the page: it is worked out from every record it is about. */
async function StaffBell({ user }: { user: SessionUser }) {
  const items = await bell(user);
  return <Bell items={items.map(({ key, text, at, fresh }) => ({ key, text, when: formatDateTime(at), fresh }))} />;
}

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const has = (a: Parameters<typeof may>[1]) => may(user, a);
  const offered: (NavLink | false)[] = [
    DASHBOARD_SCOPE.some(has) && { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
    (!user.superAdmin || user.employmentId !== null) && { href: "/my", label: "My page", icon: "my" },
    has("application.review") && {
      href: "/submissions",
      label: "Submissions",
      icon: "submissions",
      group: "Admissions",
    },
    has("enrolment.allocate") && { href: "/allocate", label: "Allocation", icon: "allocation", group: "Academics" },
    has("division.manage") && { href: "/divisions", label: "Divisions", icon: "divisions", group: "Academics" },
    has("student.unlock.details") && {
      href: "/students",
      label: "Students",
      icon: "students",
      group: "Academics",
    },
    has("fee.read") && { href: "/fee-collection", label: "Fee accounts", icon: "fee-accounts", group: "Finance" },
    has("payment.log") && {
      href: "/fee-collection/payments",
      label: "Payments",
      icon: "payments",
      group: "Finance",
    },
    // for whoever may refund, with how many wait (the owner, 8 Dec 2026)
    has("fee.refund") && {
      href: "/fee-collection/refund-requests",
      label: "Refund requests",
      icon: "refund-requests",
      group: "Finance",
      count: await pendingRefundRequests(user),
    },
    has("accounts.use") && {
      href: "/accounts",
      label: "Accounts dashboard",
      icon: "accounts",
      group: "Accounts",
    },
    has("accounts.use") && { href: "/accounts/add", label: "Add", icon: "accounts-add", group: "Accounts" },
    has("accounts.use") && {
      href: "/accounts/entries",
      label: "Entries",
      icon: "accounts-entries",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/day-close",
      label: "Day close",
      icon: "accounts-day-close",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/on-its-way",
      label: "Money on its way",
      icon: "accounts-on-its-way",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/owed",
      label: "Owed & advances",
      icon: "accounts-owed",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/money",
      label: "Money accounts",
      icon: "accounts-money",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/month-close",
      label: "Bank match & month close",
      icon: "accounts-month",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/reports",
      label: "Reports",
      icon: "accounts-reports",
      group: "Accounts",
    },
    has("accounts.use") && {
      href: "/accounts/setup",
      label: "Setup & categories",
      icon: "accounts-setup",
      group: "Accounts",
    },
    has("hr.read") && { href: "/hr", label: "HR dashboard", icon: "hr", group: "HR" },
    has("hr.read") && { href: "/hr/staff", label: "Staff", icon: "hr-staff", group: "HR" },
    has("hr.read") && { href: "/hr/leave", label: "Leave", icon: "hr-leave", group: "HR" },
    has("hr.sheet") && { href: "/hr/salaries", label: "Salaries", icon: "hr-salaries", group: "HR" },
    has("hr.read") && { href: "/hr/advances", label: "Advances", icon: "hr-advances", group: "HR" },
    (has("hr.read") || has("appraisal.fill")) && {
      href: "/hr/appraisals",
      label: "Appraisals",
      icon: "hr-appraisals",
      group: "HR",
    },
    has("hr.read") && { href: "/hr/warnings", label: "Warnings", icon: "hr-warnings", group: "HR" },
    has("hr.read") && { href: "/hr/setup", label: "HR setup", icon: "hr-setup", group: "HR" },
    (has("masters.manage") || has("institution.settings")) && {
      href: "/masters",
      label: "Masters",
      icon: "masters",
      group: "Settings",
    },
    has("institution.settings") && {
      href: "/masters/fees",
      label: "Fee structure",
      icon: "fee-structure",
      group: "Settings",
    },
  ];
  const links = offered.filter((l): l is NavLink => Boolean(l));

  return (
    <div data-density="dense" className="min-h-screen lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <StaffNav
        links={links}
        bell={
          <Suspense fallback={null}>
            <StaffBell user={user} />
          </Suspense>
        }
        name={user.fullName}
        role={roleText(user)}
        signOut={
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-white hover:bg-sidebar-accent">
              <LogOut aria-hidden="true" className="size-4" />
              Sign out
            </button>
          </form>
        }
      />
      <main id="content" className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <InstitutionTones tones={await institutionTones(user)}>{children}</InstitutionTones>
      </main>
      <Toaster />
    </div>
  );
}
