import { NavTabs } from "@/components/NavTabs";

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Masters</h1>
      <NavTabs
        tabs={[
          ["/masters", "Institutions"],
          ["/masters/programs", "Programs"],
          ["/masters/grades", "Grades"],
          ["/masters/years", "Academic years"],
          ["/masters/staff", "Staff access"],
          ["/masters/staff-members", "Staff members"],
        ]}
      />
      <div className="flex flex-col gap-4">{children}</div>
    </>
  );
}
