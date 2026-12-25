"use client";

import { ErrorPage, type ErrorProps } from "@/components/ErrorPage";

// a staff page that failed, inside the sidebar, so the rest of the portal stays one click away
export default function StaffError(props: ErrorProps) {
  return <ErrorPage {...props} home={{ href: "/", label: "Go to the start" }} />;
}
