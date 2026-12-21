import { Dashboard, type DashboardParams } from "@/components/dashboard/Dashboard";

export default function Page({ searchParams }: { searchParams: DashboardParams }) {
  return <Dashboard portal="admission" searchParams={searchParams} />;
}
