"use client";

import { ErrorPage, type ErrorProps } from "@/components/ErrorPage";

// The last catch below the root layout: sign-in, the parent form, a payment link, and a frame that failed itself. No
// link to the start, which leads to the staff's sign-in.
export default function RootError(props: ErrorProps) {
  return <ErrorPage {...props} />;
}
