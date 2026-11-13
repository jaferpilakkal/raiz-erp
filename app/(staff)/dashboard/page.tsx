import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { ROLE_LABEL } from "@/lib/authz";

export default async function DashboardPage() {
  const user = await requireUser();
  const institutions = await visibleInstitutions(user);
  return (
    <section data-testid="dashboard-shell" data-role={user.role}>
      <h1 className="text-xl font-semibold">{ROLE_LABEL[user.role]}</h1>
      <p className="text-sm text-neutral-600" data-testid="dashboard-institutions">
        {institutions.map((i) => i.name).join(" · ") || "No institution assigned yet"}
      </p>
    </section>
  );
}
