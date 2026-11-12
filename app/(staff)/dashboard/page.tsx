import { requireUser } from "@/lib/auth";

const ROLE_LABEL = {
  super_admin: "Super Admin",
  admission_officer: "Admission Officer",
  academic_coordinator: "Academic Coordinator",
} as const;

export default async function DashboardPage() {
  const user = await requireUser();
  return (
    <section data-testid="dashboard-shell" data-role={user.role}>
      <h1 className="text-xl font-semibold">{ROLE_LABEL[user.role]}</h1>
      <p className="text-sm text-neutral-600">
        {user.role === "super_admin" ? "All institutions" : `${user.institutionIds.length} institution(s) assigned`}
      </p>
    </section>
  );
}
