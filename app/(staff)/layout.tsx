import { LogOut } from "lucide-react";
import { Toaster } from "@/components/ui/toast";
import { StaffNav, type NavLink } from "@/components/StaffNav";
import { logoutAction } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";
import { can, ROLE_LABEL } from "@/lib/authz";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const may = can[user.role];
  const links = [
    (may.has("application.review") || may.has("enrolment.allocate")) && {
      href: "/dashboard",
      label: "Dashboard",
      icon: "dashboard",
    },
    may.has("application.review") && {
      href: "/submissions",
      label: "Submissions",
      icon: "submissions",
      group: "Admissions",
    },
    may.has("enrolment.allocate") && { href: "/allocate", label: "Allocation", icon: "allocation", group: "Academics" },
    may.has("division.manage") && { href: "/divisions", label: "Divisions", icon: "divisions", group: "Academics" },
    may.has("student.unlock.details") && {
      href: "/students",
      label: "Students",
      icon: "students",
      group: "Academics",
    },
    may.has("fee.read") && { href: "/fee-collection", label: "Fee accounts", icon: "fee-accounts", group: "Finance" },
    may.has("payment.log") && {
      href: "/fee-collection/payments",
      label: "Payments",
      icon: "payments",
      group: "Finance",
    },
    may.has("masters.manage") && { href: "/masters", label: "Masters", icon: "masters", group: "Settings" },
    may.has("masters.manage") && {
      href: "/masters/fees",
      label: "Fee structure",
      icon: "fee-structure",
      group: "Settings",
    },
  ].filter((l): l is NavLink => Boolean(l));

  return (
    <div data-density="dense" className="min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <StaffNav
        links={links}
        name={user.fullName}
        role={ROLE_LABEL[user.role]}
        signOut={
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-white hover:bg-sidebar-accent">
              <LogOut aria-hidden="true" className="size-4" />
              Sign out
            </button>
          </form>
        }
      />
      <main id="content" className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </main>
      <Toaster />
    </div>
  );
}
