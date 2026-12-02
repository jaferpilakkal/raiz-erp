import { Tabs } from "@/components/ui/tabs";

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold sm:text-[1.625rem]">Masters</h1>
      <Tabs
        className="mb-5"
        items={[
          { href: "/masters", label: "Institutions" },
          { href: "/masters/programs", label: "Programs" },
          { href: "/masters/grades", label: "Grades" },
          { href: "/masters/years", label: "Academic years" },
          { href: "/masters/staff", label: "Staff access" },
          { href: "/masters/staff-members", label: "Staff members" },
        ]}
      />
      <div className="flex flex-col gap-5">{children}</div>
    </>
  );
}
