import Link from "next/link";
import { logoutAction } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/authz";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">RAIZ ERP</span>
          <Link href="/dashboard">Dashboard</Link>
          {can[user.role].has("application.review") && <Link href="/submissions">Submissions</Link>}
          {can[user.role].has("division.manage") && <Link href="/divisions">Divisions</Link>}
          {can[user.role].has("student.unlock.details") && <Link href="/students">Students</Link>}
          {can[user.role].has("masters.manage") && (
            <>
              <Link href="/masters">Masters</Link>
              <Link href="/masters/fees">Fees</Link>
            </>
          )}
        </nav>
        <form action={logoutAction} className="flex items-center gap-3 text-sm">
          <span>{user.fullName}</span>
          <button className="rounded border px-3 py-1">Sign out</button>
        </form>
      </header>
      <div className="p-6">{children}</div>
    </div>
  );
}
