import { Page } from "@/components/ui/page";

/** Admission's, Academics' and Fee collection's dashboards: one template, the dashboard's width. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Page template="dashboard">{children}</Page>;
}
