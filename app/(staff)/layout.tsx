import { logoutAction } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <span className="font-semibold">RAIZ ERP</span>
        <form action={logoutAction} className="flex items-center gap-3 text-sm">
          <span>{user.fullName}</span>
          <button className="rounded border px-3 py-1">Sign out</button>
        </form>
      </header>
      <div className="p-6">{children}</div>
    </div>
  );
}
