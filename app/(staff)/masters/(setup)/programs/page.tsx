import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { ProgramCatalogue } from "../program-catalogue";

export default async function ProgramsPage() {
  if (!authorize(await requireUser(), "masters.manage").ok) notFound();
  return <ProgramCatalogue />;
}
