"use client";

import { useState } from "react";

/** `seenOf` the rows as the form was opened, kept like the fields when another section's save renews the page. */
export function Seen({ value }: { value: string }) {
  const [seen] = useState(value);
  return <input type="hidden" name="seen" value={seen} />;
}
