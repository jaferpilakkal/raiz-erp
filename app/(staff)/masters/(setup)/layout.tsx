import { NavTabs } from "@/components/NavTabs";

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold sm:text-[1.625rem]">Masters</h1>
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
      <div className="flex flex-col gap-5">{children}</div>
    </>
  );
}
