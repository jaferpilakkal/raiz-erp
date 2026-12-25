"use client";

import { ErrorPage, type ErrorProps } from "@/components/ErrorPage";

// a parent's page that failed, inside the parent's frame
export default function FamilyError(props: ErrorProps) {
  return <ErrorPage {...props} home={{ href: "/family", label: "Go to Home" }} />;
}
