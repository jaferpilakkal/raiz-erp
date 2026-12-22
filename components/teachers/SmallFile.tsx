"use client";

import { FileInput } from "@/components/ui/file-input";
import { MAX_PART_BYTES } from "@/lib/validators/documents";

/** A file of 2 MB at most, said as it is chosen: one over the request's own limit never reaches the server's check. */
export const SmallFile = (props: { name: string; accept: string }) => (
  <FileInput
    {...props}
    onChange={(e) => {
      const big = (e.target.files?.[0]?.size ?? 0) > MAX_PART_BYTES;
      e.target.setCustomValidity(big ? "The file is larger than 2 MB. Choose a smaller one." : "");
      e.target.reportValidity();
    }}
  />
);
